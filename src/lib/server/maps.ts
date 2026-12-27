// Google Geocoding and Places (server key, restricted to these APIs and to the
// server). Called only through SvelteKit routes so the key never reaches a phone.
import { tuning } from '$lib/game/config';
import { decodePolyline, encodePolyline, pathLengthKm, pickSpots, pointAlong, thinPath, type SpotCandidate } from '$lib/game/route';
import { generalActivity, kmBetween, suggestable } from '$lib/game/solo';
import type { Place, PlaceFact, PlaceVibe, SoloPlace, TripRoute } from '$lib/game/types';
import { enabled, serverEnv } from './env';

export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
	if (!enabled.google) return null;
	const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
	url.searchParams.set('latlng', `${lat},${lng}`);
	url.searchParams.set('result_type', 'point_of_interest|neighborhood|locality');
	url.searchParams.set('key', serverEnv.googleServerKey);
	const res = await fetch(url);
	if (!res.ok) return null;
	const data = (await res.json()) as { results?: { formatted_address?: string; address_components?: { long_name: string; types: string[] }[] }[] };
	const first = data.results?.[0];
	if (!first) return null;
	// Prefer a short, shareable name (neighborhood or town), never a street address.
	const comp = first.address_components ?? [];
	const pick = comp.find((c) => c.types.includes('point_of_interest')) ?? comp.find((c) => c.types.includes('neighborhood')) ?? comp.find((c) => c.types.includes('locality'));
	return pick?.long_name ?? null;
}

/** Places API (New) Text Search, used to pick the trip's destination (the arena), or spots near a point. */
/** `bias`: a box around the trip so a chain name ("Starbucks Greenway Crossing") finds the one on your drive. */
export async function searchPlaces(query: string, near?: { lat: number; lng: number }, bias?: { south: number; west: number; north: number; east: number }): Promise<Place[]> {
	if (!enabled.google) return [];
	const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'X-Goog-Api-Key': serverEnv.googleServerKey,
			'X-Goog-FieldMask': 'places.id,places.types,places.displayName,places.location,places.primaryTypeDisplayName,places.shortFormattedAddress'
		},
		body: JSON.stringify({
			textQuery: query,
			maxResultCount: near ? 8 : bias ? 8 : 5,
			...(near
				? { locationBias: { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 8000 } } }
				: bias
					? { locationBias: { rectangle: { low: { latitude: bias.south, longitude: bias.west }, high: { latitude: bias.north, longitude: bias.east } } } }
					: {})
		})
	});
	if (!res.ok) return [];
	const data = (await res.json()) as {
		places?: { id: string; types?: string[]; displayName?: { text: string }; location?: { latitude: number; longitude: number }; primaryTypeDisplayName?: { text: string }; shortFormattedAddress?: string }[];
	};
	return (data.places ?? [])
		// a search the host typed returns what they asked for; suggestions near a point follow the landmarks-and-fun-spots rule
		.filter((p) => p.location && (!near || suggestable(p.types ?? [])))
		.map((p) => ({
			name: p.displayName?.text ?? query,
			lat: p.location!.latitude,
			lng: p.location!.longitude,
			radiusKm: tuning.destinationRadiusKm,
			placeId: p.id,
			kind: p.primaryTypeDisplayName?.text,
			area: p.shortFormattedAddress
		}));
}

// --- Road trip routes ----------------------------------------------------------
// Routes API for the drive, then Places Text Search along that route for
// landmarks and Geocoding for the towns you pass. About 1 Routes call, 1 Places
// call and up to 6 Geocoding calls per planned trip; nothing runs during play.

type Waypoint = { location: { latLng: { latitude: number; longitude: number } } } | { placeId: string };
const waypoint = (p: Place): Waypoint => (p.placeId ? { placeId: p.placeId } : { location: { latLng: { latitude: p.lat, longitude: p.lng } } });

/** Why Google refused a route, in words a host can act on. */
export class RouteError extends Error {}

/** Turn Google's error reply into a plain reason, and log the raw one for the Vercel logs. */
export function routeProblem(status: number, body: unknown): string {
	const err = (body as { error?: { message?: string; status?: string; details?: { reason?: string }[] } })?.error;
	const msg = err?.message ?? '';
	const reason = err?.details?.find((d) => d.reason)?.reason ?? '';
	if (/has not been used|is disabled|SERVICE_DISABLED/i.test(msg + reason))
		return "Google's Routes API is turned off for this Google Cloud project. Turn on \"Routes API\" in Google Cloud and try again.";
	if (/referer|API_KEY_HTTP_REFERRER_BLOCKED|API_KEY_IP_ADDRESS_BLOCKED/i.test(msg + reason))
		return 'The server Google key is limited to websites or addresses, which blocks the server. Set its application restriction to None and try again.';
	if (/not authorized|API_KEY_SERVICE_BLOCKED|blocked/i.test(msg + reason))
		return 'The server Google key isn\'t allowed to use the Routes API. Add "Routes API" to the key\'s allowed APIs and try again.';
	if (/API key not valid|API_KEY_INVALID/i.test(msg + reason)) return "The server Google key isn't valid. Check GOOGLE_MAPS_SERVER_KEY in Vercel.";
	if (status === 429 || /quota|RESOURCE_EXHAUSTED/i.test(msg + (err?.status ?? ''))) return "Google's daily limit for routes was reached. Try again later.";
	if (status === 400) return "Google couldn't find a driving route between these places. Try a different start or stop.";
	return `Google's route service answered with an error (${status}).`;
}

export async function computeRoute(start: Place, destination: Place, stops: Place[]): Promise<{ path: [number, number][]; distanceKm: number; durationMin: number } | null> {
	if (!enabled.google) return null;
	const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'X-Goog-Api-Key': serverEnv.googleServerKey,
			'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline'
		},
		body: JSON.stringify({
			origin: waypoint(start),
			destination: waypoint(destination),
			intermediates: stops.slice(0, 3).map(waypoint),
			travelMode: 'DRIVE',
			polylineQuality: 'OVERVIEW'
		})
	});
	if (!res.ok) {
		const body = await res.json().catch(() => null);
		console.error('Routes API error', res.status, JSON.stringify(body)?.slice(0, 600));
		throw new RouteError(routeProblem(res.status, body));
	}
	const data = (await res.json()) as { routes?: { distanceMeters?: number; duration?: string; polyline?: { encodedPolyline?: string } }[] };
	const r = data.routes?.[0];
	const line = r?.polyline?.encodedPolyline;
	if (!r || !line) throw new RouteError("Google couldn't find a driving route between these places. Try a different start or stop.");
	const path = thinPath(decodePolyline(line), 300);
	return {
		path,
		distanceKm: Math.round((r.distanceMeters ?? pathLengthKm(path) * 1000) / 1000),
		durationMin: Math.round(parseFloat(r.duration ?? '0') / 60) || Math.round((pathLengthKm(path) / 80) * 60)
	};
}

/** Landmarks a short detour from the road, ranked by Google for the route. */
async function landmarksAlong(path: [number, number][]): Promise<SpotCandidate[]> {
	const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'X-Goog-Api-Key': serverEnv.googleServerKey,
			'X-Goog-FieldMask': 'places.id,places.types,places.displayName,places.location'
		},
		body: JSON.stringify({
			textQuery: 'historic landmarks, roadside attractions and fun local spots',
			searchAlongRouteParameters: { polyline: { encodedPolyline: encodePolyline(path) } }
		})
	});
	if (!res.ok) return [];
	const data = (await res.json()) as { places?: { id: string; types?: string[]; displayName?: { text: string }; location?: { latitude: number; longitude: number } }[] };
	return (data.places ?? [])
		.filter((p) => p.location && p.displayName?.text && suggestable(p.types ?? []))
		.map((p) => ({ name: p.displayName!.text, lat: p.location!.latitude, lng: p.location!.longitude, kind: 'landmark' as const, placeId: p.id }));
}

/** Towns you drive through: the town name at a few points along the road. */
async function townsAlong(path: [number, number][]): Promise<SpotCandidate[]> {
	const total = pathLengthKm(path);
	const marks = [0.2, 0.35, 0.5, 0.65, 0.8].map((f) => pointAlong(path, total * f));
	const found = await Promise.all(
		marks.map(async (m) => {
			const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
			url.searchParams.set('latlng', `${m.lat},${m.lng}`);
			url.searchParams.set('result_type', 'locality');
			url.searchParams.set('key', serverEnv.googleServerKey);
			try {
				const r = await fetch(url);
				if (!r.ok) return null;
				const d = (await r.json()) as { results?: { place_id?: string; address_components?: { long_name: string; types: string[] }[]; geometry?: { location?: { lat: number; lng: number } } }[] };
				const first = d.results?.[0];
				const name = first?.address_components?.find((c) => c.types.includes('locality'))?.long_name;
				const loc = first?.geometry?.location;
				return name && loc ? { name, lat: loc.lat, lng: loc.lng, kind: 'town' as const, placeId: first?.place_id } : null;
			} catch {
				return null;
			}
		})
	);
	return found.filter((x): x is NonNullable<typeof x> => !!x);
}

/** The whole plan: the drive plus towns and landmarks along it. Null when Google isn't set up or the route fails. */
export async function planTrip(start: Place, destination: Place, stops: Place[]): Promise<TripRoute | null> {
	const drive = await computeRoute(start, destination, stops);
	if (!drive) return null;
	const [landmarks, towns] = await Promise.all([landmarksAlong(drive.path).catch(() => []), townsAlong(drive.path).catch(() => [])]);
	const spots = pickSpots(drive.path, [...landmarks, ...towns], tuning.routeSpotsMax, [start, destination]);
	return { start, stops, ...drive, spots, source: 'google' };
}

// --- Solo explorer: real places nearby, with sourced facts ---------------------
// One Places Nearby Search per game setup, plus a Wikipedia lookup for places
// Google has no description for. Facts are quoted from those sources, never written by AI.

const NEARBY_FALLBACK_TYPES = ['tourist_attraction', 'museum', 'park', 'cafe'];

type Traits = {
	editorialSummary?: { text: string };
	generativeSummary?: { overview?: { text: string } };
	priceLevel?: string;
	servesBeer?: boolean;
	servesWine?: boolean;
	servesCocktails?: boolean;
	servesBrunch?: boolean;
	liveMusic?: boolean;
	goodForWatchingSports?: boolean;
	goodForGroups?: boolean;
	outdoorSeating?: boolean;
	allowsDogs?: boolean;
	menuForChildren?: boolean;
};
type NearbyPlace = Traits & { id: string; types?: string[]; displayName?: { text: string }; location?: { latitude: number; longitude: number }; primaryTypeDisplayName?: { text: string } };

/** Fields that describe what a place is like. All are in the same Places tier as the editorial summary we already ask for. */
const TRAIT_FIELDS = ['editorialSummary', 'priceLevel', 'servesBeer', 'servesWine', 'servesCocktails', 'servesBrunch', 'liveMusic', 'goodForWatchingSports', 'goodForGroups', 'outdoorSeating', 'allowsDogs', 'menuForChildren'];

const GENERIC_TYPES = /^(point_of_interest|establishment|food|store|premise|political|locality|geocode|health)$/;
const PRICE: Record<string, string> = { PRICE_LEVEL_INEXPENSIVE: 'cheap', PRICE_LEVEL_MODERATE: 'mid-priced', PRICE_LEVEL_EXPENSIVE: 'upscale', PRICE_LEVEL_VERY_EXPENSIVE: 'very upscale' };

/** What a place is like, in plain words, from Google's fields. */
export function vibeFrom(p: Traits & { types?: string[]; primaryTypeDisplayName?: { text: string } }): PlaceVibe {
	const kinds = [p.primaryTypeDisplayName?.text, ...(p.types ?? []).filter((t) => !GENERIC_TYPES.test(t)).map((t) => t.replace(/_/g, ' '))]
		.filter((k): k is string => !!k)
		.filter((k, i, a) => a.findIndex((x) => x.toLowerCase() === k.toLowerCase()) === i)
		.slice(0, 4);
	const tags = [
		p.servesCocktails && 'cocktails',
		p.servesBeer && 'beer',
		p.servesWine && 'wine',
		p.servesBrunch && 'brunch',
		p.liveMusic && 'live music',
		p.goodForWatchingSports && 'sports on TV',
		p.goodForGroups && 'good for groups',
		p.outdoorSeating && 'outdoor seating',
		p.allowsDogs && 'dog friendly',
		p.menuForChildren && 'kid friendly',
		p.priceLevel && PRICE[p.priceLevel]
	].filter((t): t is string => !!t);
	const summary = (p.generativeSummary?.overview?.text ?? p.editorialSummary?.text)?.trim();
	return { kinds, tags, ...(summary ? { summary: firstSentence(summary) } : {}) };
}

/**
 * Place Details for one place the host picked (the bar for a night out, a Pride spot):
 * what kind of place it is and what it's known for. One call per pick, in the
 * Place Details Enterprise + Atmosphere tier.
 */
export async function placeVibe(placeId: string): Promise<PlaceVibe | null> {
	if (!enabled.google || !/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) return null;
	const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
		headers: { 'X-Goog-Api-Key': serverEnv.googleServerKey, 'X-Goog-FieldMask': ['types', 'primaryTypeDisplayName', 'generativeSummary', ...TRAIT_FIELDS].join(',') }
	});
	if (!res.ok) {
		console.error('Place details failed', res.status, await res.text().catch(() => ''));
		return null;
	}
	return vibeFrom((await res.json()) as NearbyPlace);
}

async function nearbySearch(lat: number, lng: number, radiusKm: number, types: string[]): Promise<{ ok: boolean; status: number; places: NearbyPlace[] }> {
	const res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'X-Goog-Api-Key': serverEnv.googleServerKey,
			'X-Goog-FieldMask': ['id', 'types', 'displayName', 'location', 'primaryTypeDisplayName', ...TRAIT_FIELDS].map((f) => `places.${f}`).join(',')
		},
		body: JSON.stringify({
			includedTypes: types,
			maxResultCount: 20,
			rankPreference: 'POPULARITY',
			locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: Math.min(50000, Math.round(radiusKm * 1000)) } }
		})
	});
	if (!res.ok) {
		console.error('Places nearby search failed', res.status, await res.text().catch(() => ''));
		return { ok: false, status: res.status, places: [] };
	}
	const data = (await res.json()) as { places?: NearbyPlace[] };
	return { ok: true, status: 200, places: data.places ?? [] };
}

/** Real places within radiusKm, most popular first, each with a fact where a source has one. */
export async function nearbyPlaces(lat: number, lng: number, radiusKm: number, want = 10, types: string[] = generalActivity.types): Promise<SoloPlace[]> {
	if (!enabled.google) return [];
	let found = await nearbySearch(lat, lng, radiusKm, types);
	if (!found.ok && found.status === 400) found = await nearbySearch(lat, lng, radiusKm, NEARBY_FALLBACK_TYPES);
	const seen = new Set<string>();
	const places: SoloPlace[] = [];
	for (const p of found.places) {
		const name = p.displayName?.text?.trim();
		if (!name || !p.location || seen.has(name.toLowerCase())) continue;
		if (!suggestable(p.types ?? [])) continue; // landmarks and fun spots only: no religious places unless historic
		seen.add(name.toLowerCase());
		const at = { lat: p.location.latitude, lng: p.location.longitude };
		const summary = p.editorialSummary?.text?.trim();
		places.push({ name, ...at, placeId: p.id, kind: p.primaryTypeDisplayName?.text, km: Math.round(kmBetween({ lat, lng }, at) * 100) / 100, fact: summary ? { text: firstSentence(summary), source: 'Google' } : null, vibe: vibeFrom(p) });
		if (places.length >= want + 4) break;
	}
	// Wikipedia facts for places Google has no description for (a few lookups at most).
	await Promise.all(places.filter((p) => !p.fact).slice(0, 8).map(async (p) => (p.fact = await wikipediaFact(p))));
	return places;
}

/** The first sentence of a text, at most about 220 characters. */
export function firstSentence(text: string): string {
	const clean = text.replace(/\s+/g, ' ').trim();
	const m = clean.match(/^(.{20,220}?[.!?])(\s|$)/);
	if (m) return m[1];
	return clean.length > 220 ? clean.slice(0, 217).replace(/\s+\S*$/, '') + '…' : clean;
}

/** Do a place name and a Wikipedia article title name the same thing? */
export function sameName(place: string, title: string): boolean {
	const words = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['the', 'and', 'park', 'museum', 'church', 'library'].includes(w));
	const a = words(place);
	const b = new Set(words(title));
	if (!a.length || !b.size) return place.toLowerCase().trim() === title.toLowerCase().trim();
	const shared = a.filter((w) => b.has(w)).length;
	return shared >= Math.min(2, a.length);
}

const WIKI_HEADERS = { 'user-agent': 'SnapScramble/0.1 (photo scavenger hunt prototype)' };

/** A Wikipedia article within 300 m whose title matches the place, summarized to one sentence. */
async function wikipediaFact(p: SoloPlace): Promise<PlaceFact | null> {
	try {
		const geo = new URL('https://en.wikipedia.org/w/api.php');
		geo.search = new URLSearchParams({ action: 'query', list: 'geosearch', gscoord: `${p.lat}|${p.lng}`, gsradius: '300', gslimit: '8', format: 'json', origin: '*' }).toString();
		const res = await fetch(geo, { headers: WIKI_HEADERS, signal: AbortSignal.timeout(4000) });
		if (!res.ok) return null;
		const hits = ((await res.json()) as { query?: { geosearch?: { title: string }[] } }).query?.geosearch ?? [];
		const hit = hits.find((h) => sameName(p.name, h.title));
		if (!hit) return null;
		const sum = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`, { headers: WIKI_HEADERS, signal: AbortSignal.timeout(4000) });
		if (!sum.ok) return null;
		const data = (await sum.json()) as { extract?: string; type?: string; content_urls?: { mobile?: { page?: string } } };
		if (!data.extract || data.type === 'disambiguation') return null;
		return { text: firstSentence(data.extract), source: 'Wikipedia', url: data.content_urls?.mobile?.page };
	} catch {
		return null;
	}
}
