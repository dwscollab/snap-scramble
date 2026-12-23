import { error, json } from '@sveltejs/kit';
import { canFavorite } from '$lib/game/rules';
import type { PresetId } from '$lib/game/types';
import { requireMember, settle } from '$lib/server/games';
import { hostLine } from '$lib/server/ai';
import { supabaseAdmin } from '$lib/server/supabase';
import type { RequestHandler } from './$types';

type Body =
	| { action: 'start' | 'end' | 'finish' }
	| { action: 'vote'; photoId: string; approve: boolean }
	| { action: 'challenge'; photoId: string }
	| { action: 'rule'; photoId: string; ruling: 'pass' | 'fail' }
	| { action: 'favorite'; photoId: string }
	| { action: 'preset'; preset: PresetId }
	| { action: 'time_warning'; minutes: number };

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const body = (await request.json()) as Body;
	const hostOnly = ['start', 'end', 'finish', 'rule', 'time_warning'].includes(body.action);
	const { snapshot: s, player, isHost } = await requireMember(locals, params.id, { host: hostOnly });
	const db = supabaseAdmin();
	const now = new Date();

	switch (body.action) {
		case 'start': {
			if (s.game.status !== 'lobby') break;
			const ends = s.game.timerMinutes ? new Date(now.getTime() + s.game.timerMinutes * 60_000).toISOString() : null;
			await db.from('games').update({ status: 'live', started_at: now.toISOString(), ends_at: ends }).eq('id', s.game.id);
			break;
		}
		case 'end':
			await db.from('games').update({ status: 'favorites' }).eq('id', s.game.id).in('status', ['lobby', 'live']);
			break;
		case 'finish':
			await db.from('games').update({ status: 'ended', ended_at: now.toISOString() }).eq('id', s.game.id);
			break;
		case 'vote': {
			if (!player) error(403, 'Only players vote');
			const photo = s.photos.find((p) => p.id === body.photoId);
			if (!photo || photo.playerId === player.id) error(400, 'You can\'t vote on that photo');
			await db.from('votes').upsert({ photo_id: photo.id, player_id: player.id, game_id: s.game.id, approve: !!body.approve });
			break;
		}
		case 'challenge': {
			if (!player) error(403, 'Only players can challenge');
			await db.from('photos').update({ challenged: true }).eq('id', body.photoId).eq('game_id', s.game.id).is('host_ruling', null);
			break;
		}
		case 'rule': {
			const photo = s.photos.find((p) => p.id === body.photoId);
			if (!photo) error(404, 'Photo not found');
			// A playing host can't settle their own photos.
			if (s.game.hostPlays && player && photo.playerId === player.id) error(403, 'You can\'t rule on your own photo');
			await db.from('photos').update({ host_ruling: body.ruling === 'pass' ? 'pass' : 'fail' }).eq('id', photo.id);
			break;
		}
		case 'favorite': {
			if (!player) error(403, 'Only players pick favorites');
			if (s.game.status !== 'favorites') error(400, 'Favorites open when the hunt ends');
			if (!canFavorite(s, player.id, body.photoId)) error(400, 'You can\'t pick that photo');
			const has = s.favorites.some((f) => f.playerId === player.id && f.photoId === body.photoId);
			if (has) await db.from('favorites').delete().eq('photo_id', body.photoId).eq('player_id', player.id);
			else await db.from('favorites').insert({ photo_id: body.photoId, player_id: player.id, game_id: s.game.id });
			break;
		}
		case 'preset': {
			if (!player) error(403, 'Only players have presets');
			await db.from('players').update({ preset: body.preset }).eq('id', player.id);
			break;
		}
		case 'time_warning': {
			const text = await hostLine(s.game.characterId, s.game.rating, 'time_warning', { minutes: body.minutes });
			await db.from('host_lines').insert({ game_id: s.game.id, event: 'time_warning', text });
			break;
		}
		default:
			error(400, 'Unknown action');
	}
	void isHost;
	const after = await settle(s);
	return json({ snapshot: after });
};
