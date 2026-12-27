import { error, json } from '@sveltejs/kit';
import { isLocked } from '$lib/game/route';
import { placeCheck, withBlurTest } from '$lib/game/rules';
import type { PhotoLocation, PresetId } from '$lib/game/types';
import { judgePhoto } from '$lib/server/ai';
import { getSnapshot, requireMember, settle } from '$lib/server/games';
import { reverseGeocode } from '$lib/server/maps';
import { safeKey } from '$lib/server/storage';
import { supabaseAdmin } from '$lib/server/supabase';
import type { RequestHandler } from './$types';

// Record a photo that the phone already uploaded (encrypted) to photo storage, then judge it.
export const POST: RequestHandler = async ({ params, request, locals }) => {
	const { snapshot: s, player } = await requireMember(locals, params.id);
	if (!player) error(403, 'Only players submit photos');
	if (s.game.status !== 'live') error(400, 'The game isn\'t running');
	const body = (await request.json()) as {
		promptId: string;
		key: string;
		originalKey: string;
		preset: PresetId;
		location: PhotoLocation | null;
		judgeImage: string;
		blurTest?: boolean;
	};
	const prompt = s.game.prompts.find((p) => p.id === body.promptId);
	if (!prompt) error(400, 'Unknown prompt');
	if (isLocked(prompt)) error(400, 'That prompt opens when you get close to it');
	if (!safeKey(body.key) || !safeKey(body.originalKey)) error(400, 'Bad photo key');
	const loc = body.location && Number.isFinite(body.location.lat) && Number.isFinite(body.location.lng) ? body.location : null;
	const db = supabaseAdmin();
	const check = placeCheck(prompt.place, loc);
	const placeName = loc ? await reverseGeocode(loc.lat, loc.lng).catch(() => null) : null;
	const { data: row, error: e } = await db
		.from('photos')
		.insert({
			game_id: s.game.id,
			player_id: player.id,
			prompt_id: prompt.id,
			storage_key: body.key,
			original_key: body.originalKey,
			preset: body.preset,
			location: loc,
			place_name: placeName,
			place_check: check
		})
		.select('id')
		.single();
	if (e) error(500, e.message);
	await settle(s);

	// Judge (AI first; a timeout sends the photo to a vote). The AI also looks for nudity
	// even when the group votes on every photo, so sensitive photos reach the host.
	// Always judged, even when it's too far from the place, so nudity is always caught.
	{
		const before = (await getSnapshot(s.game.id))!;
		const judged = await judgePhoto(prompt.text, (body.judgeImage ?? '').slice(0, 400_000));
		const result = body.blurTest === true ? withBlurTest(judged) : judged;
		await db.from('photos').update({ judge: result }).eq('id', row.id);
		await settle(before);
	}
	const after = await getSnapshot(s.game.id);
	return json({ photo: after?.photos.find((p) => p.id === row.id) ?? null });
};
