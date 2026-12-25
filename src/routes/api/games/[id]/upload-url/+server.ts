import { error, json } from '@sveltejs/kit';
import { requireMember } from '$lib/server/games';
import { safeKey, uploadTargets } from '$lib/server/storage';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const { player, snapshot } = await requireMember(locals, params.id);
	if (!player || snapshot.game.status !== 'live') error(403, 'Uploads are open while the game is live');
	const { keys } = (await request.json()) as { keys: string[] };
	if (!Array.isArray(keys) || keys.length > 2 || !keys.every(safeKey)) error(400, 'Bad keys');
	const targets = await uploadTargets(params.id, keys);
	return json({ urls: targets.map((t) => t.url), targets });
};
