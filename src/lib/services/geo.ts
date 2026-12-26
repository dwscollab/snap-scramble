// Place names and destination search. Server mode calls Google Geocoding and
// Places through SvelteKit routes (server key stays on the server).
import { tuning } from '$lib/game/config';
import { demoRoute } from '$lib/game/route';
import { activities, demoPlaces, generalActivity } from '$lib/game/solo';
import type { Place, PlaceVibe, SoloPlace, TripRoute } from '$lib/game/types';
import { services } from './env';

export const demoDestination: Place = { name: 'Hockey arena (demo)', lat: 37.3327, lng: -121.901, radiusKm: tuning.destinationRadiusKm };
/** Demo start and stop points: a pretend drive about 50 miles south of the arena. */
const demoPoints: Record<'start' | 'stop', Place> = {
	start: { name: 'Home (demo)', lat: 36.6, lng: -121.89, radiusKm: 1 },
	stop: { name: 'Lunch stop (demo)', lat: 36.95, lng: -121.75, radiusKm: 1 }
};

export const geo = {
	async reverse(lat: number, lng: number): Promise<string | null> {
		if (services.geo === 'mock') return `Near ${lat.toFixed(3)}, ${lng.toFixed(3)}`;
		try {
			const res = await fetch(`/api/geo/reverse?lat=${lat}&lng=${lng}`);
			if (!res.ok) return null;
			return ((await res.json()) as { name: string | null }).name;
		} catch {
			return null;
		}
	},

	/** LGBTQ+ bars and queer-owned spots near a point, for the Pride pack. */
	async pride(near: { lat: number; lng: number }): Promise<Place[]> {
		if (services.geo === 'mock') {
			return ['The Glitter Room (demo)', 'Chosen Family Bar (demo)', 'Rainbow Records (demo)'].map((name, i) => ({ name, lat: near.lat + 0.004 * (i + 1), lng: near.lng - 0.003 * i, radiusKm: 0.3, kind: i === 2 ? 'Store' : 'Bar' }));
		}
		try {
			const res = await fetch(`/api/geo/places?q=${encodeURIComponent('LGBTQ+ bars and queer-owned businesses')}&lat=${near.lat}&lng=${near.lng}`);
			if (!res.ok) return [];
			return ((await res.json()) as { places: Place[] }).places.map((p) => ({ ...p, radiusKm: 0.3 }));
		} catch {
			return [];
		}
	},

	async search(q: string, role: 'destination' | 'start' | 'stop' = 'destination'): Promise<Place[]> {
		const query = q.trim();
		if (services.geo === 'mock') {
			const base = role === 'destination' ? demoDestination : demoPoints[role];
			return [{ ...base, name: query ? `${query} (demo location)` : base.name }];
		}
		if (!query) return [];
		try {
			const res = await fetch(`/api/geo/places?q=${encodeURIComponent(query)}`);
			if (!res.ok) return [];
			return ((await res.json()) as { places: Place[] }).places;
		} catch {
			return [];
		}
	},

	/** Solo explorer: real places near a point, each with a sourced fact where one exists. */
	async nearby(center: { lat: number; lng: number }, radiusKm: number, activity = 'general', nightlife = false): Promise<SoloPlace[]> {
		if (services.geo === 'mock') return demoPlaces(center, radiusKm, activities.find((a) => a.id === activity) ?? generalActivity, nightlife);
		try {
			const res = await fetch('/api/geo/nearby', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ lat: center.lat, lng: center.lng, radiusKm, activity, nightlife })
			});
			if (!res.ok) return [];
			return ((await res.json()) as { places: SoloPlace[] }).places;
		} catch {
			return [];
		}
	},

	/** What a picked place is like (its kind and traits from Google), for prompts that fit it. */
	async details(placeId?: string): Promise<PlaceVibe | null> {
		if (!placeId || services.geo === 'mock') return null;
		try {
			const res = await fetch('/api/geo/details', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ placeId }) });
			if (!res.ok) return null;
			return ((await res.json()) as { vibe: PlaceVibe | null }).vibe;
		} catch {
			return null;
		}
	},

	/** Why the last route couldn't be planned, when the server said. */
	routeError: null as string | null,

	/** Plan the drive: the road plus towns and landmarks along it. Null if it couldn't be planned (see routeError). */
	async route(start: Place, destination: Place, stops: Place[]): Promise<TripRoute | null> {
		this.routeError = null;
		if (services.geo === 'mock') return demoRoute(start, destination, stops);
		try {
			const res = await fetch('/api/geo/route', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ start, destination, stops })
			});
			if (!res.ok) {
				this.routeError = ((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? null;
				return null;
			}
			return ((await res.json()) as { route: TripRoute }).route;
		} catch {
			return null;
		}
	}
};
