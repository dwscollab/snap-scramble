import { error, json } from '@sveltejs/kit';
import { tuning } from '$lib/game/config';
import { nearbyPlaces } from '$lib/server/maps';
import { activities, generalActivity } from '$lib/game/solo';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	// With Supabase on, only signed-in hosts can spend Places calls.
	if (locals.supabase && !(await locals.getUser())) error(401, 'Sign in first');
	const b = (await request.json().catch(() => null)) as { lat?: number; lng?: number; radiusKm?: number; activity?: string } | null;
	if (!b || !Number.isFinite(b.lat) || !Number.isFinite(b.lng)) error(400, 'Location needed');
	const radiusKm = Math.min(Math.max(Number(b.radiusKm) || tuning.solo.radiusChoices[0], 0.5), 20);
	const activity = activities.find((a) => a.id === b.activity) ?? generalActivity;
	return json({ places: await nearbyPlaces(b.lat!, b.lng!, radiusKm, 10, activity.types) });
};
