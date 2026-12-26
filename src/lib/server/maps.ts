// Google Geocoding and Places (server key, restricted to these APIs and to the
// server). Called only through SvelteKit routes so the key never reaches a phone.
import { tuning } from '$lib/game/config';
import { decodePolyline, encodePolyline, pathLengthKm, pickSpots, pointAlong, thinPath, type SpotCandidate } from '$lib/game/route';
import type { Place, TripRoute } from '$lib/game/types';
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

/** Places API (New) Text Search, used to pick the trip's destination (the arena). */
export async function searchPlaces(query: string): Promise<Place[]> {
	if (!enabled.google) return [];
	const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'X-Goog-Api-Key': serverEnv.googleServerKey,
			'X-Goog-FieldMask': 'places.id,places.displayName,places.location,places.primaryTypeDisplayName,places.shortFormattedAddress'
		},
		body: JSON.stringify({ textQuery: query, maxResultCount: 5 })
	});
	if (!res.ok) return [];
	const data = (await res.json()) as {
		places?: { id: string; displayName?: { text: string }; location?: { latitude: number; longitude: number }; primaryTypeDisplayName?: { text: string }; shortFormattedAddress?: string }[];
	};
	return (data.places ?? [])
		.filter((p) => p.location)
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
			'X-Goog-FieldMask': 'places.id,places.displayName,places.location'
		},
		body: JSON.stringify({
			textQuery: 'famous landmarks and roadside attractions',
			searchAlongRouteParameters: { polyline: { encodedPolyline: encodePolyline(path) } }
		})
	});
	if (!res.ok) return [];
	const data = (await res.json()) as { places?: { id: string; displayName?: { text: string }; location?: { latitude: number; longitude: number } }[] };
	return (data.places ?? [])
		.filter((p) => p.location && p.displayName?.text)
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
