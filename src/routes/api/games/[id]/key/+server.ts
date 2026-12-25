import { error, json } from '@sveltejs/kit';
import { requireMember } from '$lib/server/games';
import { supabaseAdmin } from '$lib/server/supabase';
import type { RequestHandler } from './$types';

// The game's photo key, for members only. Phones encrypt before upload and
// decrypt after download, so R2 only ever holds ciphertext.
export const GET: RequestHandler = async ({ params, locals, setHeaders }) => {
	await requireMember(locals, params.id);
	const { data, error: e } = await supabaseAdmin().rpc('game_key_get', { g: params.id });
	if (e) error(500, `Could not read the game's photo key: ${e.message}`);
	if (!data) error(410, 'This game\'s photos have been deleted');
	setHeaders({ 'cache-control': 'private, no-store' });
	return json({ key: data as string });
};
