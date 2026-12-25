import { json } from '@sveltejs/kit';
import { requireMember } from '$lib/server/games';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, locals }) => {
	const { snapshot, player } = await requireMember(locals, params.id);
	return json({ snapshot, playerId: player?.id ?? null });
};
