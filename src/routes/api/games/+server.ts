import { error, json } from '@sveltejs/kit';
import { makePlayerToken } from '$lib/server/claim';
import { scheduleProblem } from '$lib/game/waves';
import type { WeekendSchedule } from '$lib/game/types';
import { makeCode } from '$lib/game/rules';
import { cleanNickname } from '$lib/game/rules';
import { ratingAllowed } from '$lib/game/config';
import { personalDetailIssue } from '$lib/game/promptlist';
import type { GamePrompt, GameSettings, PresetId } from '$lib/game/types';
import { b64encode } from '$lib/photo/crypto';
import { supabaseAdmin } from '$lib/server/supabase';
import type { RequestHandler } from './$types';

// Create a game (signed-in hosts only).
export const POST: RequestHandler = async ({ request, locals }) => {
	const user = await locals.getUser();
	if (!user || user.is_anonymous) error(401, 'Hosts sign in with email to set up a game');
	const body = (await request.json()) as { settings: GameSettings; prompts: GamePrompt[]; host: { nickname: string; preset: PresetId } };
	const { settings, prompts, host } = body;
	// Prototype: After Dark comes from the #AFTERDARK link. Real version: check the host's code here.
	if ((settings.rating === '18plus' || settings.rating === '21plus') && !settings.afterDark) error(403, 'Adult categories are locked');
	const clean = prompts
		.filter((p) => ratingAllowed(p.rating, settings.rating) && !(p.source === 'host' && personalDetailIssue(p.text)))
		.slice(0, 30);
	if (!clean.length) error(400, 'The prompt list is empty');

	const db = supabaseAdmin();
	let game: { id: string; code: string } | null = null;
	for (let i = 0; i < 5 && !game; i++) {
		const res: { data: { id: string; code: string } | null; error: { code: string; message: string } | null } = await db
			.from('games')
			.insert({
				code: makeCode(),
				host_id: user.id,
				title: settings.title.slice(0, 60) || 'Snap Scramble',
				occasion: settings.occasion,
				rating: settings.rating,
				settings: {
					packs: settings.packs,
					promptCount: settings.promptCount,
					timerMinutes: settings.timerMinutes,
					hostPlays: settings.hostPlays,
					judging: settings.judging,
					characterId: settings.characterId,
					destination: settings.destination,
					route: settings.occasion === 'road_trip' ? (settings.route ?? null) : null,
					schedule: settings.occasion === 'weekend' ? cleanSchedule(settings.schedule) : null,
					explore: settings.occasion === 'solo' ? (settings.explore ?? null) : null,
					spots: Array.isArray(settings.spots) ? settings.spots.slice(0, 3) : null,
					afterDark: settings.afterDark,
					allowTeams: !!settings.allowTeams && settings.occasion !== 'solo',
					players: ['two', 'small', 'group'].includes(settings.players ?? '') ? settings.players : null,
					drops: settings.drops && settings.occasion !== 'weekend' && settings.occasion !== 'solo' ? { size: Math.min(6, Math.max(1, Math.round(Number(settings.drops.size) || 3))), minutes: Math.min(120, Math.max(5, Math.round(Number(settings.drops.minutes) || 15))) } : null,
					about: typeof settings.about === 'string' ? settings.about.slice(0, 140) : null
				},
				prompts: clean
			})
			.select('id, code')
			.single();
		if (!res.error) game = res.data;
		else if (res.error.code !== '23505') error(500, res.error.message); // 23505: code collision, try another
	}
	if (!game) error(500, 'Could not create a game code');

	const key = b64encode(crypto.getRandomValues(new Uint8Array(32)));
	// Stored in the private schema through a server-only function (see schema.sql).
	const { error: ke } = await db.rpc('game_key_put', { g: game.id, k: key });
	if (ke) {
		await db.from('games').delete().eq('id', game.id);
		error(500, `Could not save the game's photo key: ${ke.message}`);
	}
	const { data: player, error: pe } = await db
		.from('players')
		.insert({ game_id: game.id, user_id: user.id, nickname: cleanNickname(host.nickname) || 'Host', preset: host.preset, is_host: true, consent_at: settings.afterDark ? new Date().toISOString() : null })
		.select('id')
		.single();
	if (pe) error(500, pe.message);
	return json({ gameId: game.id, code: game.code, playerId: player.id, token: makePlayerToken(game.id, player.id) });
};

/** Keep only a well-formed weekend schedule from the request. */
function cleanSchedule(v: unknown): WeekendSchedule | null {
	const s = v as Partial<WeekendSchedule> | null | undefined;
	if (!s || !Array.isArray(s.batchAt) || !Array.isArray(s.labels) || typeof s.endAt !== 'number') return null;
	const batchAt = s.batchAt.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)).slice(0, 4);
	const labels = s.labels.map((l) => String(l).slice(0, 30)).slice(0, batchAt.length);
	return scheduleProblem({ batchAt, labels, endAt: s.endAt }) ? null : { batchAt, labels, endAt: s.endAt };
}
