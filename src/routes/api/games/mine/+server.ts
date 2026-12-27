import { json } from '@sveltejs/kit';
import { supabaseAdmin } from '$lib/server/supabase';
import type { MyGame } from '$lib/services/backend';
import type { RequestHandler } from './$types';

/** Every game this account hosted or played in, newest first. */
export const GET: RequestHandler = async ({ locals }) => {
	const user = locals.supabase ? await locals.getUser() : null;
	if (!user) return json({ games: [], guest: true });
	const db = supabaseAdmin();
	const { data: rows } = await db.from('players').select('game_id, is_host').eq('user_id', user.id).limit(200);
	const ids = [...new Set((rows ?? []).map((r) => r.game_id as string))];
	if (!ids.length) return json({ games: [], guest: !!user.is_anonymous });
	const { data: games } = await db.from('games').select('id, title, occasion, rating, status, created_at, ended_at, host_id').in('id', ids).order('created_at', { ascending: false }).limit(100);
	const out: MyGame[] = (games ?? []).map((g) => ({
		id: g.id,
		title: g.title,
		occasion: g.occasion,
		rating: g.rating,
		status: g.status,
		createdAt: Date.parse(g.created_at),
		endedAt: g.ended_at ? Date.parse(g.ended_at) : null,
		role: g.host_id === user.id ? 'host' : 'player'
	}));
	return json({ games: out, guest: !!user.is_anonymous });
};
