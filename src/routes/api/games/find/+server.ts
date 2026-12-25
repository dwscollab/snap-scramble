import { error, json } from '@sveltejs/kit';
import { supabaseAdmin } from '$lib/server/supabase';
import type { RequestHandler } from './$types';

// Look up a game by join code. Returns only what the join screen needs.
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!(await locals.getUser())) error(401, 'Sign in first');
	const code = (url.searchParams.get('code') ?? '').trim().toUpperCase();
	if (!/^[A-Z0-9]{5}$/.test(code)) return json(null);
	const db = supabaseAdmin();
	const { data: g } = await db.from('games').select('id, title, occasion, rating, status').eq('code', code).maybeSingle();
	if (!g || g.status === 'ended') return json(null);
	const { data: host } = await db.from('players').select('nickname').eq('game_id', g.id).eq('is_host', true).maybeSingle();
	return json({ gameId: g.id, title: g.title, occasion: g.occasion, rating: g.rating, status: g.status, hostNickname: host?.nickname ?? 'Host' });
};
