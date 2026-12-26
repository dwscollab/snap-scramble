import { error, json } from '@sveltejs/kit';
import { placeVibe } from '$lib/server/maps';
import type { RequestHandler } from './$types';

/** What a picked place is like (kind, summary, traits), for prompts that fit it. */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (locals.supabase && !(await locals.getUser())) error(401, 'Sign in first');
	const b = (await request.json().catch(() => null)) as { placeId?: string } | null;
	if (!b?.placeId) error(400, 'Place needed');
	return json({ vibe: await placeVibe(b.placeId) });
};
