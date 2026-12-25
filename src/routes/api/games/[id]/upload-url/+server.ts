import { error, json } from '@sveltejs/kit';
import { requireMember } from '$lib/server/games';
import { safeKey, uploadUrl } from '$lib/server/r2';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const { player, snapshot } = await requireMember(locals, params.id);
	if (!player || snapshot.game.status !== 'live') error(403, 'Uploads are open while the game is live');
	const { keys } = (await request.json()) as { keys: string[] };
	if (!Array.isArray(keys) || keys.length > 2 || !keys.every(safeKey)) error(400, 'Bad keys');
	const urls = await Promise.all(keys.map((k) => uploadUrl(params.id, k)));
	return json({ urls });
};
