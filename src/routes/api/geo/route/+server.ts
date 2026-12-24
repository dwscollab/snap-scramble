import { error, json } from '@sveltejs/kit';
import { planTrip } from '$lib/server/maps';
import type { Place } from '$lib/game/types';
import type { RequestHandler } from './$types';

const okPlace = (p: unknown): p is Place =>
	!!p && typeof p === 'object' && Number.isFinite((p as Place).lat) && Number.isFinite((p as Place).lng) && typeof (p as Place).name === 'string';

// Plan a road trip's drive: route, towns and landmarks (host setup only).
export const POST: RequestHandler = async ({ request, locals }) => {
	// With Supabase on, only signed-in hosts plan routes (Google calls cost money).
	if (locals.supabase) {
		const user = await locals.getUser();
		if (!user || user.is_anonymous) error(401, 'Sign in first');
	}
	const body = (await request.json()) as { start?: unknown; destination?: unknown; stops?: unknown[] };
	if (!okPlace(body.start) || !okPlace(body.destination)) error(400, 'Pick a start and a destination');
	const stops = (Array.isArray(body.stops) ? body.stops : []).filter(okPlace).slice(0, 3);
	const route = await planTrip(body.start, body.destination, stops);
	if (!route) error(502, 'The route service did not answer');
	return json({ route });
};
