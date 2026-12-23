import { error, json } from '@sveltejs/kit';
import { draftPrompts } from '$lib/server/ai';
import type { GameSettings } from '$lib/game/types';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const { settings } = (await request.json()) as { settings: GameSettings };
	if (!settings || !Array.isArray(settings.packs)) error(400, 'Bad request');
	// With Supabase on, only signed-in hosts draft prompts (AI calls cost money).
	if (locals.supabase) {
		const user = await locals.getUser();
		if (!user || user.is_anonymous) error(401, 'Sign in first');
	}
	if ((settings.rating === '18plus' || settings.rating === '21plus') && !settings.afterDark) error(403, 'Adult categories are locked');
	return json({ prompts: await draftPrompts({ ...settings, promptCount: Math.min(30, Math.max(4, settings.promptCount)) }) });
};
