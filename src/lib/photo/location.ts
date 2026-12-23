// Where a photo was taken: GPS at the moment of the shot first, then the photo's
// own saved location (camera-roll picks; iOS Safari strips it from camera shots),
// then, only in the demo, a simulated position along a pretend route.
// No location at all: the photo posts with "location unknown" and no pin.
import { tuning } from '$lib/game/config';
import type { PhotoLocation, Place } from '$lib/game/types';

export type GeoState = 'unknown' | 'granted' | 'denied' | 'unsupported';

function geoSupported(): boolean {
	return typeof navigator !== 'undefined' && 'geolocation' in navigator;
}

/** Start a fix right as the shutter is pressed. Resolves null on denial or timeout. */
export function startFix(timeoutMs = 15000): Promise<PhotoLocation | null> {
	if (!geoSupported()) return Promise.resolve(null);
	return new Promise((resolve) => {
		let done = false;
		const timer = setTimeout(() => {
			if (!done) {
				done = true;
				resolve(null);
			}
		}, timeoutMs + 1000);
		try {
			navigator.geolocation.getCurrentPosition(
				(pos) => {
					if (done) return;
					done = true;
					clearTimeout(timer);
					resolve({
						lat: pos.coords.latitude,
						lng: pos.coords.longitude,
						accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
						source: 'gps',
						at: pos.timestamp || Date.now()
					});
				},
				() => {
					if (done) return;
					done = true;
					clearTimeout(timer);
					resolve(null);
				},
				{ enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 }
			);
		} catch {
			done = true;
			clearTimeout(timer);
			resolve(null);
		}
	});
}

export async function geoPermission(): Promise<GeoState> {
	if (!geoSupported()) return 'unsupported';
	try {
		const p = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
		if (p?.state === 'granted') return 'granted';
		if (p?.state === 'denied') return 'denied';
	} catch {
		/* Safari before 16 has no permissions.query for geolocation */
	}
	return 'unknown';
}

/** Read GPS saved in the file (Android camera, most camera-roll picks). */
export async function exifLocation(file: Blob): Promise<PhotoLocation | null> {
	try {
		const exifr = await import('exifr');
		const gps = await exifr.gps(file);
		if (gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude)) {
			let at = Date.now();
			try {
				const meta = await exifr.parse(file, ['DateTimeOriginal']);
				if (meta?.DateTimeOriginal instanceof Date) at = meta.DateTimeOriginal.getTime();
			} catch {
				/* no date */
			}
			return { lat: gps.latitude, lng: gps.longitude, accuracy: null, source: 'exif', at };
		}
	} catch {
		/* unreadable or no EXIF */
	}
	return null;
}

/** Demo only: a pretend drive from a start point to the destination, by game time. */
export const demoStart = { lat: 36.6, lng: -121.89 };
export function demoLocation(destination: Place | null, startedAt: number | null, durationMin: number, now = Date.now()): PhotoLocation {
	const end = destination ?? { lat: 37.33, lng: -121.9 };
	const span = Math.max(10, durationMin) * 60_000;
	const t = startedAt ? Math.min(1, Math.max(0, (now - startedAt) / span)) : 0.5;
	const jitter = () => (Math.random() - 0.5) * 0.01;
	return {
		lat: demoStart.lat + (end.lat - demoStart.lat) * t + jitter(),
		lng: demoStart.lng + (end.lng - demoStart.lng) * t + jitter(),
		accuracy: 25,
		source: 'demo',
		at: now
	};
}

export interface PickLocationInput {
	file: Blob;
	fix: Promise<PhotoLocation | null> | null;
	fromCamera: boolean;
	demo: { destination: Place | null; startedAt: number | null; durationMin: number } | null;
}

export async function pickLocation({ file, fix, fromCamera, demo }: PickLocationInput): Promise<PhotoLocation | null> {
	const gps = fix ? await fix : null;
	if (gps && Date.now() - gps.at <= tuning.gpsMaxAgeMs) return gps;
	const exif = await exifLocation(file);
	if (exif && (!fromCamera || Date.now() - exif.at < 10 * 60_000 || exif.at === 0)) return exif;
	if (gps && fromCamera) return gps; // an older fix still beats nothing for an in-app shot
	if (demo) return demoLocation(demo.destination, demo.startedAt, demo.durationMin);
	return null;
}
