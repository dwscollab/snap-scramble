import { error, json } from '@sveltejs/kit';
import { hostLine } from '$lib/server/ai';
import type { HostEvent, Rating } from '$lib/game/types';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	// With Supabase on, only signed-in players can spend AI calls.
	if (locals.supabase && !(await locals.getUser())) error(401, 'Sign in first');
	const b = (await request.json()) as { characterId: string; rating: Rating; event: HostEvent; vars: Record<string, string | number> };
	if (!b || typeof b.characterId !== 'string' || typeof b.event !== 'string') error(400, 'Bad request');
	return json({ text: await hostLine(b.characterId, b.rating, b.event, b.vars ?? {}) });
};
