import { error, json } from '@sveltejs/kit';
import { communityPrompts } from '$lib/game/community';
import { ratingOrder } from '$lib/game/config';
import type { Rating } from '$lib/game/types';
import { supabaseAdmin } from '$lib/server/supabase';
import type { RequestHandler } from './$types';

/** The shared library: host-written prompts from finished games that passed review. */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (locals.supabase && !(await locals.getUser())) error(401, 'Sign in first');
	const r = url.searchParams.get('rating') as Rating | null;
	const rating = r && ratingOrder.includes(r) ? r : 'family';
	const { data, error: err } = await supabaseAdmin()
		.from('games')
		.select('occasion, rating, prompts')
		.eq('status', 'ended')
		.order('ended_at', { ascending: false })
		.limit(300);
	if (err) return json({ prompts: [] });
	return json({ prompts: communityPrompts(data ?? [], rating).slice(0, 200) });
};
