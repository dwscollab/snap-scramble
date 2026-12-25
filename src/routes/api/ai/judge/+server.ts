import { error, json } from '@sveltejs/kit';
import { judgePhoto } from '$lib/server/ai';
import type { RequestHandler } from './$types';

// Used by the local (mock-data) mode when AI is switched on. Supabase mode judges inside /photos.
export const POST: RequestHandler = async ({ request, locals }) => {
	// With Supabase on, only signed-in players can spend AI calls.
	if (locals.supabase && !(await locals.getUser())) error(401, 'Sign in first');
	const { promptText, imageBase64 } = (await request.json()) as { promptText: string; imageBase64: string };
	if (typeof promptText !== 'string' || typeof imageBase64 !== 'string' || imageBase64.length > 400_000) error(400, 'Bad request');
	return json(await judgePhoto(promptText.slice(0, 120), imageBase64));
};
