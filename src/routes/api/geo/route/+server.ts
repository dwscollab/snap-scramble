import { error, json } from '@sveltejs/kit';
import { planTrip, RouteError } from '$lib/server/maps';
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
	let route;
	try {
		route = await planTrip(body.start, body.destination, stops);
	} catch (e) {
		if (e instanceof RouteError) error(502, e.message);
		console.error('route planning failed', e);
		error(502, "The route service didn't answer. Try again in a minute.");
	}
	if (!route) error(503, "Google Maps isn't set up on this site, so drives can't be planned yet.");
	return json({ route });
};
