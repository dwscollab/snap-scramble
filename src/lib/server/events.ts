// Events happening near a game (concerts, games, shows) from Ticketmaster's free
// Discovery API, so the AI can write a prompt or two about them. Off unless
// TICKETMASTER_API_KEY is set. One call per prompt draft; nothing runs during play.
import { serverEnv } from './env';

export interface NearbyEvent {
	name: string;
	venue?: string;
	/** Local start, like "2026-12-26 19:30". */
	when?: string;
	kind?: string;
}

export async function eventsNear(lat: number, lng: number, radiusKm: number, from: number, to: number): Promise<NearbyEvent[]> {
	if (!serverEnv.ticketmasterKey) return [];
	const url = new URL('https://app.ticketmaster.com/discovery/v2/events.json');
	url.searchParams.set('apikey', serverEnv.ticketmasterKey);
	url.searchParams.set('latlong', `${lat.toFixed(4)},${lng.toFixed(4)}`);
	url.searchParams.set('radius', String(Math.max(1, Math.round(radiusKm * 0.621371))));
	url.searchParams.set('unit', 'miles');
	url.searchParams.set('startDateTime', new Date(from).toISOString().replace(/\.\d{3}Z$/, 'Z'));
	url.searchParams.set('endDateTime', new Date(to).toISOString().replace(/\.\d{3}Z$/, 'Z'));
	url.searchParams.set('sort', 'date,asc');
	url.searchParams.set('size', '8');
	try {
		const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
		if (!res.ok) return [];
		const data = (await res.json()) as {
			_embedded?: { events?: { name?: string; dates?: { start?: { localDate?: string; localTime?: string } }; classifications?: { segment?: { name?: string }; genre?: { name?: string } }[]; _embedded?: { venues?: { name?: string }[] } }[] };
		};
		const seen = new Set<string>();
		return (data._embedded?.events ?? [])
			.filter((e) => e.name && !seen.has(e.name) && seen.add(e.name))
			.slice(0, 5)
			.map((e) => ({
				name: clean(e.name!),
				venue: e._embedded?.venues?.[0]?.name ? clean(e._embedded.venues[0].name) : undefined,
				when: [e.dates?.start?.localDate, e.dates?.start?.localTime?.slice(0, 5)].filter(Boolean).join(' ') || undefined,
				kind: [e.classifications?.[0]?.segment?.name, e.classifications?.[0]?.genre?.name].filter((x) => x && x !== 'Undefined').join(', ') || undefined
			}));
	} catch {
		return [];
	}
}

const clean = (s: string) => s.replace(/[\r\n<>]+/g, ' ').trim().slice(0, 90);
