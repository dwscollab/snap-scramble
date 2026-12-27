import { error, json } from '@sveltejs/kit';
import { draftPrompts } from '$lib/server/ai';
import type { GameSettings } from '$lib/game/types';
import type { Config } from '@sveltejs/adapter-vercel';
import type { RequestHandler } from './$types';

// Writing a full list can take longer than the default function limit.
export const config: Config = { maxDuration: 60 };

export const POST: RequestHandler = async ({ request, locals }) => {
	const { settings, avoid } = (await request.json()) as { settings: GameSettings; avoid?: unknown };
	const seen = Array.isArray(avoid) ? avoid.filter((t): t is string => typeof t === 'string').slice(0, 80).map((t) => t.replace(/[\r\n|]+/g, ' ').slice(0, 140)) : [];
	if (!settings || !Array.isArray(settings.packs)) error(400, 'Bad request');
	// With Supabase on, only signed-in hosts draft prompts (AI calls cost money).
	if (locals.supabase) {
		const user = await locals.getUser();
		if (!user || user.is_anonymous) error(401, 'Sign in first');
	}
	if ((settings.rating === '18plus' || settings.rating === '21plus') && !settings.afterDark) error(403, 'Adult categories are locked');
	return json(await draftPrompts({ ...settings, promptCount: Math.min(30, Math.max(4, settings.promptCount)) }, 3, seen));
};
