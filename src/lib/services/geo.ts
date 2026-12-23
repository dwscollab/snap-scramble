// Place names and destination search. Server mode calls Google Geocoding and
// Places through SvelteKit routes (server key stays on the server).
import { tuning } from '$lib/game/config';
import type { Place } from '$lib/game/types';
import { services } from './env';

export const demoDestination: Place = { name: 'Hockey arena (demo)', lat: 37.3327, lng: -121.901, radiusKm: tuning.destinationRadiusKm };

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

	async search(q: string): Promise<Place[]> {
		const query = q.trim();
		if (services.geo === 'mock') {
			return [{ ...demoDestination, name: query ? `${query} (demo location)` : demoDestination.name }];
		}
		if (!query) return [];
		try {
			const res = await fetch(`/api/geo/places?q=${encodeURIComponent(query)}`);
			if (!res.ok) return [];
			return ((await res.json()) as { places: Place[] }).places;
		} catch {
			return [];
		}
	}
};
