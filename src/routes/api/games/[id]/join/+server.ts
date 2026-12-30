import { error, json } from '@sveltejs/kit';
import { cleanNickname, isBooted } from '$lib/game/rules';
import type { PresetId } from '$lib/game/types';
import { getSnapshot, settle } from '$lib/server/games';
import { supabaseAdmin } from '$lib/server/supabase';
import { makePlayerToken } from '$lib/server/claim';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const user = await locals.getUser();
	if (!user) error(401, 'Sign in first');
	const { nickname, preset, consent } = (await request.json()) as { nickname: string; preset: PresetId; consent: boolean };
	const before = await getSnapshot(params.id);
	if (!before || before.game.status === 'ended') error(404, 'Game not found');
	const adult = before.game.rating === '18plus' || before.game.rating === '21plus';
	// Adult games: every player signs in (not a guest) and gives their own confirmation.
	if (adult && (user.is_anonymous || !consent)) error(403, 'Adult games need a signed-in player who confirms their age');
	const db = supabaseAdmin();
	const { data: existing } = await db.from('players').select('id').eq('game_id', params.id).eq('user_id', user.id).maybeSingle();
	if (existing && isBooted(before.game, existing.id)) error(403, 'The host removed you from this game');
	if (existing) return json({ playerId: existing.id, token: makePlayerToken(params.id, existing.id) });
	let name = cleanNickname(nickname) || 'Player';
	if (before.players.some((p) => p.nickname.toLowerCase() === name.toLowerCase())) name = `${name} ${before.players.length + 1}`.slice(0, 20);
	const { data, error: e } = await db
		.from('players')
		.insert({ game_id: params.id, user_id: user.id, nickname: name, preset, consent_at: adult ? new Date().toISOString() : null })
		.select('id')
		.single();
	if (e) error(500, e.message);
	await settle(before);
	return json({ playerId: data.id, token: makePlayerToken(params.id, data.id) });
};
