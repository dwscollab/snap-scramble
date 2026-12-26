import { error, json } from '@sveltejs/kit';
import { tuning } from '$lib/game/config';
import { nearbyPlaces } from '$lib/server/maps';
import { activities, generalActivity, nightlifeTypes } from '$lib/game/solo';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	// With Supabase on, only signed-in hosts can spend Places calls.
	if (locals.supabase && !(await locals.getUser())) error(401, 'Sign in first');
	const b = (await request.json().catch(() => null)) as { lat?: number; lng?: number; radiusKm?: number; activity?: string; nightlife?: boolean } | null;
	if (!b || !Number.isFinite(b.lat) || !Number.isFinite(b.lng)) error(400, 'Location needed');
	const radiusKm = Math.min(Math.max(Number(b.radiusKm) || tuning.solo.radiusChoices[0], 0.5), 20);
	const activity = activities.find((a) => a.id === b.activity) ?? generalActivity;
	// 21+ outings mix in bars and clubs (a fun local business, never a liquor store)
	const types = b.nightlife === true && activity.id === 'general' ? [...activity.types, ...nightlifeTypes] : activity.types;
	return json({ places: await nearbyPlaces(b.lat!, b.lng!, radiusKm, 10, types) });
};
