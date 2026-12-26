// Route prompts for road trips: the drive's shape, spots along it, prompts set at
// those spots, and when they open. Pure functions, shared by every backend and
// the server, and unit tested.
import { ratingAllowed, tuning } from './config';
import { distanceKm } from './rules';
import type { Difficulty, Game, GamePrompt, GameSettings, Place, PromptType, Rating, RouteSpot, TripRoute } from './types';
import { asMystery } from './mystery';

type LatLng = { lat: number; lng: number };

/** Decode a Google encoded polyline (precision 5) into [lat, lng] points. */
export function decodePolyline(str: string): [number, number][] {
	const out: [number, number][] = [];
	let i = 0;
	let lat = 0;
	let lng = 0;
	const next = (): number | null => {
		let result = 0;
		let shift = 0;
		let b: number;
		do {
			if (i >= str.length) return null;
			b = str.charCodeAt(i++) - 63;
			result |= (b & 0x1f) << shift;
			shift += 5;
		} while (b >= 0x20);
		return result & 1 ? ~(result >> 1) : result >> 1;
	};
	while (i < str.length) {
		const dLat = next();
		const dLng = next();
		if (dLat === null || dLng === null) break;
		lat += dLat;
		lng += dLng;
		out.push([lat / 1e5, lng / 1e5]);
	}
	return out;
}

/** Encode [lat, lng] points as a Google polyline (for search along the route). */
export function encodePolyline(path: [number, number][]): string {
	let out = '';
	let pLat = 0;
	let pLng = 0;
	const enc = (v: number) => {
		let n = v < 0 ? ~(v << 1) : v << 1;
		let s = '';
		while (n >= 0x20) {
			s += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
			n >>= 5;
		}
		return s + String.fromCharCode(n + 63);
	};
	for (const [la, ln] of path) {
		const lat = Math.round(la * 1e5);
		const lng = Math.round(ln * 1e5);
		out += enc(lat - pLat) + enc(lng - pLng);
		pLat = lat;
		pLng = lng;
	}
	return out;
}

/** Keep at most `max` points, always keeping the first and last. */
export function thinPath(path: [number, number][], max = 300): [number, number][] {
	if (path.length <= max) return path;
	const step = (path.length - 1) / (max - 1);
	const out: [number, number][] = [];
	for (let k = 0; k < max; k++) out.push(path[Math.round(k * step)]);
	return out;
}

const pt = (p: [number, number]): LatLng => ({ lat: p[0], lng: p[1] });

export function pathLengthKm(path: [number, number][]): number {
	let d = 0;
	for (let k = 1; k < path.length; k++) d += distanceKm(pt(path[k - 1]), pt(path[k]));
	return d;
}

/**
 * Where a point sits relative to the road: how far along it (km from the start)
 * and how far off it. Projects onto each segment in a flat local frame, which is
 * plenty accurate for segments a few km long.
 */
export function projectOnPath(path: [number, number][], p: LatLng): { alongKm: number; offKm: number } {
	if (path.length === 0) return { alongKm: 0, offKm: Infinity };
	if (path.length === 1) return { alongKm: 0, offKm: distanceKm(pt(path[0]), p) };
	let best = { alongKm: 0, offKm: Infinity };
	let run = 0;
	for (let k = 1; k < path.length; k++) {
		const a = pt(path[k - 1]);
		const b = pt(path[k]);
		const segKm = distanceKm(a, b);
		const kx = 111.32 * Math.cos((a.lat * Math.PI) / 180);
		const ky = 110.57;
		const bx = (b.lng - a.lng) * kx;
		const by = (b.lat - a.lat) * ky;
		const px = (p.lng - a.lng) * kx;
		const py = (p.lat - a.lat) * ky;
		const len2 = bx * bx + by * by;
		const t = len2 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
		const off = Math.hypot(px - bx * t, py - by * t);
		if (off < best.offKm) best = { alongKm: run + segKm * t, offKm: off };
		run += segKm;
	}
	return best;
}

/** The point `km` along the road (clamped to its ends). */
export function pointAlong(path: [number, number][], km: number): LatLng {
	if (!path.length) return { lat: 0, lng: 0 };
	let run = 0;
	for (let k = 1; k < path.length; k++) {
		const a = pt(path[k - 1]);
		const b = pt(path[k]);
		const seg = distanceKm(a, b);
		if (run + seg >= km) {
			const t = seg ? (km - run) / seg : 0;
			return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
		}
		run += seg;
	}
	return pt(path[path.length - 1]);
}

export interface SpotCandidate {
	name: string;
	lat: number;
	lng: number;
	kind: 'town' | 'landmark';
	placeId?: string;
}

/**
 * Pick up to `max` spots spread along the drive: on the road (no detours), not in
 * the first 8% (you've barely left) or last 8% (the destination prompts cover
 * that), no repeats, spaced out, and a mix of towns and landmarks.
 */
export function pickSpots(path: [number, number][], candidates: SpotCandidate[], max = tuning.routeSpotsMax, avoid: Place[] = []): RouteSpot[] {
	const total = pathLengthKm(path);
	if (total < 15 || !candidates.length) return [];
	const seen = new Set<string>();
	const placed = candidates
		.map((c) => ({ c, ...projectOnPath(path, c) }))
		.filter(({ c, offKm, alongKm }) => {
			const key = c.name.trim().toLowerCase();
			if (!key || seen.has(key)) return false;
			seen.add(key);
			if (avoid.some((a) => distanceKm(a, c) < 3)) return false;
			return offKm <= tuning.routeMaxOffKm && alongKm >= total * 0.08 && alongKm <= total * 0.92;
		})
		.sort((a, b) => a.alongKm - b.alongKm);
	const gap = (total * 0.84) / (max + 1);
	const chosen: typeof placed = [];
	// first pass alternates kinds so a long drive isn't all towns
	for (const want of ['landmark', 'town', null] as const) {
		for (const p of placed) {
			if (chosen.length >= max) break;
			if (chosen.includes(p) || (want && p.c.kind !== want && chosen.length < max / 2)) continue;
			if (chosen.some((q) => Math.abs(q.alongKm - p.alongKm) < gap * 0.6)) continue;
			chosen.push(p);
		}
	}
	return chosen
		.sort((a, b) => a.alongKm - b.alongKm)
		.map(({ c, alongKm }) => ({
			name: c.name.slice(0, 40),
			lat: c.lat,
			lng: c.lng,
			kind: c.kind,
			placeId: c.placeId,
			alongKm: Math.round(alongKm * 10) / 10,
			radiusKm: c.kind === 'town' ? tuning.townRadiusKm : tuning.landmarkRadiusKm
		}));
}

/** How many of the game's prompts go to spots along the drive. */
export function routePromptCount(settings: Pick<GameSettings, 'occasion' | 'route' | 'promptCount'>): number {
	if (settings.occasion !== 'road_trip' || !settings.route?.spots.length) return 0;
	return Math.min(settings.route.spots.length, Math.max(2, Math.round(settings.promptCount * tuning.routePromptShare)));
}

// Library-style route prompts, used when AI is off or busy. Every one is family
// rated and works from a passenger seat; the stop-only one says so.
interface Template {
	text: (name: string) => string;
	type: PromptType;
	difficulty: Difficulty;
	passengersOnly: boolean;
	involvesPeople?: boolean;
}
const townTemplates: Template[] = [
	{ text: (n) => `A sign that says ${n}`, type: 'find_fast', difficulty: 'easy', passengersOnly: true },
	{ text: (n) => `A shop in ${n} with a funny name`, type: 'place', difficulty: 'medium', passengersOnly: true },
	{ text: (n) => `The tallest thing you can see in ${n}`, type: 'place', difficulty: 'medium', passengersOnly: true },
	{ text: (n) => `Something only ${n} would have`, type: 'creative', difficulty: 'hard', passengersOnly: true }
];
const landmarkTemplates: Template[] = [
	{ text: (n) => `${n}, from the car window`, type: 'place', difficulty: 'medium', passengersOnly: true },
	{ text: (n) => `A thumbs up in front of ${n}`, type: 'place', difficulty: 'medium', passengersOnly: true },
	{ text: (n) => `Your team with ${n} behind you, at a stop`, type: 'group', difficulty: 'hard', passengersOnly: false, involvesPeople: true }
];

function hash(s: string): number {
	let h = 0;
	for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0;
	return Math.abs(h);
}

/** Short enough to stay under 15 words with any template. */
function shortName(name: string): string {
	const clean = name.replace(/\s*\((demo[^)]*)\)\s*$/i, '').trim();
	return clean.split(/\s+/).slice(0, 5).join(' ');
}

export function spotPromptId(spot: RouteSpot, i: number): string {
	return `route-${i}-${hash(spot.name).toString(36)}`;
}

export function templatePrompt(spot: RouteSpot, i: number, rating: Rating, variant = 0): GamePrompt {
	const bank = spot.kind === 'town' ? townTemplates : landmarkTemplates;
	const t = bank[(hash(spot.name) + i + variant) % bank.length];
	const r: Rating = ratingAllowed('family', rating) ? 'family' : rating;
	return {
		id: spotPromptId(spot, i) + (variant ? `-v${variant}` : ''),
		text: t.text(shortName(spot.name)),
		rating: r,
		occasions: ['road_trip'],
		type: t.type,
		difficulty: t.difficulty,
		passengersOnly: t.passengersOnly,
		involvesPeople: t.involvesPeople,
		source: 'library',
		pack: 'route',
		place: { name: spot.name, lat: spot.lat, lng: spot.lng, radiusKm: spot.radiusKm, placeId: spot.placeId },
		alongKm: spot.alongKm,
		unlockedAt: null,
		unlockedBy: null,
		points: tuning.points[t.difficulty]
	};
}

/** One template prompt per spot, earliest spots first, up to the game's share. */
export function routePrompts(settings: Pick<GameSettings, 'occasion' | 'route' | 'promptCount' | 'rating'>): GamePrompt[] {
	const n = routePromptCount(settings);
	if (!n || !settings.route) return [];
	const spots = spreadPick(settings.route.spots, n);
	const list = spots.map((s) => templatePrompt(s, settings.route!.spots.indexOf(s), settings.rating));
	// one mystery stop at a landmark (not a town) away from the start and the end
	if (list.length >= 4) {
		const mid = spots.map((s, i) => ({ s, i })).filter(({ s, i }) => s.kind !== 'town' && i > 0 && i < spots.length - 1);
		const pick = mid[Math.floor(mid.length / 2)];
		if (pick) list[pick.i] = asMystery(list[pick.i]);
	}
	return list;
}

/** Pick n items spread evenly through a list (keeps the first and last). */
export function spreadPick<T>(list: T[], n: number): T[] {
	if (n >= list.length) return [...list];
	if (n <= 1) return list.slice(0, n);
	const out: T[] = [];
	for (let k = 0; k < n; k++) out.push(list[Math.round((k * (list.length - 1)) / (n - 1))]);
	return out;
}

export const isRoutePrompt = (p: GamePrompt) => typeof p.alongKm === 'number';
/** Locked: a route prompt you haven't reached yet, or an all-night prompt whose wave hasn't dropped. */
export const isLocked = (p: GamePrompt) => (isRoutePrompt(p) || (p.wave ?? 0) > 0) && !p.unlockedAt;

/**
 * Should this route prompt open for someone at `pos`? Yes when they're within
 * the unlock distance of the place, or (with a route) within that distance of
 * it along the road, or already past it.
 */
export function shouldUnlock(p: GamePrompt, pos: LatLng, route: TripRoute | null | undefined): boolean {
	if (!isLocked(p) || !p.place) return false;
	if (distanceKm(p.place, pos) <= tuning.routeUnlockKm) return true;
	if (route?.path.length && typeof p.alongKm === 'number') {
		const where = projectOnPath(route.path, pos);
		if (where.offKm <= tuning.routeMaxOffKm * 2 && where.alongKm >= p.alongKm - tuning.routeUnlockKm) return true;
	}
	return false;
}

/** How far ahead (km along the road) a locked prompt is from `pos`, or null if unknown. */
export function kmAhead(p: GamePrompt, pos: LatLng | null, route: TripRoute | null | undefined): number | null {
	if (!pos || !p.place) return null;
	if (route?.path.length && typeof p.alongKm === 'number') {
		const where = projectOnPath(route.path, pos);
		if (where.offKm <= tuning.routeMaxOffKm * 2) return Math.max(0, p.alongKm - where.alongKm);
	}
	return distanceKm(p.place, pos);
}

export const kmToMiles = (km: number) => km * 0.621371;
export function milesLabel(km: number): string {
	const mi = kmToMiles(km);
	if (mi < 0.75) return 'under a mile';
	const n = mi < 10 ? Math.round(mi * 2) / 2 : Math.round(mi);
	return `${n} ${n === 1 ? 'mile' : 'miles'}`;
}
/** Short distances in everyday words: "a quarter mile", "half a mile", then miles. */
export function nearLabel(km: number): string {
	const mi = kmToMiles(km);
	if (mi < 0.375) return 'a quarter mile';
	if (mi < 0.75) return 'half a mile';
	return milesLabel(km);
}
export function durationLabel(min: number): string {
	const h = Math.floor(min / 60);
	const m = Math.round(min % 60);
	if (!h) return `${m} min`;
	return m ? `${h} hr ${m} min` : `${h} hr`;
}

/**
 * The demo's pretend drive: a gentle curve from the start to the destination,
 * with made-up towns and landmarks (clearly marked as demo) spaced along it.
 */
export function demoRoute(start: Place, destination: Place, stops: Place[] = []): TripRoute {
	const pts: LatLng[] = [start, ...stops, destination];
	const path: [number, number][] = [];
	for (let k = 1; k < pts.length; k++) {
		const a = pts[k - 1];
		const b = pts[k];
		const n = 40;
		for (let j = k === 1 ? 0 : 1; j <= n; j++) {
			const t = j / n;
			const bend = Math.sin(t * Math.PI) * 0.06 * (k % 2 ? 1 : -1);
			path.push([a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t + bend]);
		}
	}
	const names: [string, 'town' | 'landmark'][] = [
		['Pinecrest (demo town)', 'town'],
		['Giant Orange Stand (demo landmark)', 'landmark'],
		['Maple Flats (demo town)', 'town'],
		['Old Mission Bell (demo landmark)', 'landmark'],
		['Windmill Hill (demo landmark)', 'landmark'],
		['Cedar Junction (demo town)', 'town']
	];
	const total = pathLengthKm(path);
	const candidates: SpotCandidate[] = names.map(([name, kind], i) => {
		const at = pointAlong(path, total * (0.15 + (0.7 * i) / (names.length - 1)));
		return { name, kind, ...at };
	});
	return {
		start,
		stops,
		path,
		distanceKm: Math.round(total),
		durationMin: Math.round((total / 80) * 60),
		spots: pickSpots(path, candidates, tuning.routeSpotsMax, [destination]),
		source: 'demo'
	};
}

/**
 * Open one route prompt in a game. Returns the new prompt list and the opened
 * prompt, or null when there's nothing to do (already open, not a route prompt,
 * or the phone isn't close enough yet). Used by the mock backend and the server.
 */
export function openRoutePrompt(
	game: Pick<Game, 'prompts' | 'route'>,
	promptId: string,
	how: { near: LatLng } | 'host',
	now = Date.now()
): { prompts: GamePrompt[]; opened: GamePrompt } | null {
	const target = game.prompts.find((p) => p.id === promptId);
	if (!target || !isLocked(target)) return null;
	if (how !== 'host' && !shouldUnlock(target, how.near, game.route)) return null;
	const opened: GamePrompt = { ...target, unlockedAt: now, unlockedBy: how === 'host' ? 'host' : 'near' };
	return { prompts: game.prompts.map((p) => (p.id === promptId ? opened : p)), opened };
}
