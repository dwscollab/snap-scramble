import { error, json } from '@sveltejs/kit';
import { requireMember } from '$lib/server/games';
import { supabaseAdmin } from '$lib/server/supabase';
import type { RequestHandler } from './$types';

// The game's photo key, for members only. Phones encrypt before upload and
// decrypt after download, so R2 only ever holds ciphertext.
export const GET: RequestHandler = async ({ params, locals, setHeaders }) => {
	await requireMember(locals, params.id);
	const { data } = await supabaseAdmin().schema('private').from('game_keys').select('key_b64').eq('game_id', params.id).maybeSingle();
	if (!data) error(410, 'This game\'s photos have been deleted');
	setHeaders({ 'cache-control': 'private, no-store' });
	return json({ key: data.key_b64 });
};
