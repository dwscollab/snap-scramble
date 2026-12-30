import { error, json } from '@sveltejs/kit';
import { readPlayerToken } from '$lib/server/claim';
import { isBooted } from '$lib/game/rules';
import { getSnapshot } from '$lib/server/games';
import { supabaseAdmin } from '$lib/server/supabase';
import type { RequestHandler } from './$types';

// Puts a phone back in a game as the same player after its session was lost.
// The phone shows the token it got when it joined; the player row moves to the
// phone's current account, so their photos and score come with them.
export const POST: RequestHandler = async ({ params, request, locals }) => {
	const user = await locals.getUser();
	if (!user) error(401, 'Sign in first');
	const { token } = (await request.json()) as { token?: string };
	const playerId = readPlayerToken(token ?? '', params.id);
	if (!playerId) error(403, "That isn't a player in this game");
	const snapshot = await getSnapshot(params.id);
	if (!snapshot) error(404, 'Game not found');
	const db = supabaseAdmin();
	const { data: row } = await db.from('players').select('id, user_id, is_host').eq('id', playerId).eq('game_id', params.id).maybeSingle();
	if (!row) error(404, 'That player left the game');
	if (isBooted(snapshot.game, row.id)) error(403, 'The host removed you from this game');
	if (row.user_id === user.id) return json({ playerId: row.id });
	// The host signs in with email to get back in, so hosting can't move to a guest account.
	if (row.is_host) error(403, 'Hosts sign in with email to get back in');
	const { data: other } = await db.from('players').select('id').eq('game_id', params.id).eq('user_id', user.id).maybeSingle();
	if (other) error(409, 'This phone is already a different player in this game');
	const { error: e } = await db.from('players').update({ user_id: user.id }).eq('id', row.id);
	if (e) error(500, e.message);
	return json({ playerId: row.id });
};
