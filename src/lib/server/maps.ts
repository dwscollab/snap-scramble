// Google Geocoding and Places (server key, restricted to these APIs and to the
// server). Called only through SvelteKit routes so the key never reaches a phone.
import { tuning } from '$lib/game/config';
import type { Place } from '$lib/game/types';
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
			'X-Goog-FieldMask': 'places.id,places.displayName,places.location'
		},
		body: JSON.stringify({ textQuery: query, maxResultCount: 5 })
	});
	if (!res.ok) return [];
	const data = (await res.json()) as { places?: { id: string; displayName?: { text: string }; location?: { latitude: number; longitude: number } }[] };
	return (data.places ?? [])
		.filter((p) => p.location)
		.map((p) => ({ name: p.displayName?.text ?? query, lat: p.location!.latitude, lng: p.location!.longitude, radiusKm: tuning.destinationRadiusKm, placeId: p.id }));
}
