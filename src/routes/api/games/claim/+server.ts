import { error, json } from '@sveltejs/kit';
import { CLAIM_DAYS, makeClaimToken, readClaimToken } from '$lib/server/claim';
import { supabaseAdmin } from '$lib/server/supabase';
import type { RequestHandler } from './$types';

/** A guest asks for a token before signing in with email. */
export const GET: RequestHandler = async ({ locals }) => {
	const user = locals.supabase ? await locals.getUser() : null;
	if (!user?.is_anonymous) error(400, 'Only guest accounts need this');
	return json({ token: makeClaimToken(user.id) });
};

/** After signing in, move the guest's games from the last 30 days to this account. */
export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.supabase ? await locals.getUser() : null;
	if (!user || user.is_anonymous) error(401, 'Sign in with email first');
	const { token } = (await request.json().catch(() => ({}))) as { token?: string };
	const guestId = readClaimToken(token ?? '');
	if (!guestId) error(400, 'That link has expired. Start again from Your games.');
	if (guestId === user.id) return json({ moved: 0 });
	const db = supabaseAdmin();
	const since = new Date(Date.now() - CLAIM_DAYS * 24 * 3600_000).toISOString();
	const { data: rows } = await db.from('players').select('id, game_id').eq('user_id', guestId);
	if (!rows?.length) return json({ moved: 0 });
	const { data: recent } = await db.from('games').select('id').in('id', rows.map((r) => r.game_id)).gte('created_at', since);
	const keep = new Set((recent ?? []).map((g) => g.id as string));
	const { data: mine } = await db.from('players').select('game_id').eq('user_id', user.id).in('game_id', [...keep]);
	const already = new Set((mine ?? []).map((m) => m.game_id as string));
	let moved = 0;
	for (const r of rows) {
		if (!keep.has(r.game_id) || already.has(r.game_id)) continue;
		const { error: err } = await db.from('players').update({ user_id: user.id }).eq('id', r.id);
		if (!err) moved++;
	}
	return json({ moved });
};
