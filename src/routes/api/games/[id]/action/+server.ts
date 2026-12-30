import { error, json } from '@sveltejs/kit';
import { applyCrew, CrewError, crewActions, type CrewAction } from '$lib/game/crew';
import { teamInviteOk } from '$lib/server/claim';
import { canFavorite } from '$lib/game/rules';
import { openRoutePrompt } from '$lib/game/route';
import { batchLabel, openWave, waveLine } from '$lib/game/waves';
import { hostContext } from '$lib/game/narrator';
import type { PresetId } from '$lib/game/types';
import { requireMember, settle, updateCrew } from '$lib/server/games';
import { hostLine, reviewHostPrompts } from '$lib/server/ai';
import { shareCandidates } from '$lib/game/community';
import { supabaseAdmin } from '$lib/server/supabase';
import { deletePhotoFiles } from '$lib/server/storage';
import type { RequestHandler } from './$types';

type Body =
	| { action: 'start' | 'end' | 'finish' }
	| { action: 'vote'; photoId: string; approve: boolean }
	| { action: 'challenge'; photoId: string }
	| { action: 'rule'; photoId: string; ruling: 'pass' | 'fail' }
	| { action: 'favorite'; photoId: string }
	| { action: 'preset'; preset: PresetId }
	| { action: 'time_warning'; minutes: number }
	| { action: 'unlock'; promptId: string; host?: boolean; lat?: number; lng?: number }
	| { action: 'remove'; photoId: string }
	| { action: 'wave'; wave: number; host?: boolean };

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const body = (await request.json()) as Body;
	const hostOnly = ['start', 'end', 'finish', 'rule', 'time_warning', 'remove', 'judge', 'boot'].includes(body.action) || ((body.action === 'unlock' || body.action === 'wave') && !!body.host);
	const { snapshot: s, player, isHost } = await requireMember(locals, params.id, { host: hostOnly });
	const db = supabaseAdmin();
	const now = new Date();

	if ((crewActions as readonly string[]).includes(body.action)) {
		const ca = body as unknown as CrewAction;
		await updateCrew(s.game.id, (snap) => {
			try {
				const team = ca.action === 'team_request' ? snap.game.crew?.teams.find((t) => t.id === ca.teamId) : undefined;
				return applyCrew(snap.game, snap.players, { playerId: player?.id ?? null, isHost }, ca, {
					inviteOk: !!team && ca.action === 'team_request' && teamInviteOk(ca.invite, snap.game.id, team.id, team.leadId)
				});
			} catch (e) {
				if (e instanceof CrewError) error(e.status, e.message);
				throw e;
			}
		});
		return json({ snapshot: await settle(s) });
	}

	switch (body.action) {
		case 'start': {
			if (s.game.status !== 'lobby') break;
			const ends = s.game.schedule ? new Date(s.game.schedule.endAt).toISOString() : s.game.timerMinutes ? new Date(now.getTime() + s.game.timerMinutes * 60_000).toISOString() : null;
			await db.from('games').update({ status: 'live', started_at: now.toISOString(), ends_at: ends }).eq('id', s.game.id);
			break;
		}
		case 'end':
			await db.from('games').update({ status: 'favorites' }).eq('id', s.game.id).in('status', ['lobby', 'live']);
			break;
		case 'finish': {
			await db.from('games').update({ status: 'ended', ended_at: now.toISOString() }).eq('id', s.game.id);
			// Shared library: check host-written prompts a player completed, and mark the ones other hosts can use.
			const candidates = shareCandidates(s);
			if (candidates.length) {
				const ok = await reviewHostPrompts(candidates.map((p) => ({ text: p.text, rating: p.rating })));
				const verdict = new Map(candidates.map((p, i) => [p.id, ok[i]]));
				const prompts = s.game.prompts.map((p) => (verdict.has(p.id) ? { ...p, shareable: verdict.get(p.id) } : p));
				await db.from('games').update({ prompts }).eq('id', s.game.id);
			}
			break;
		}
		case 'vote': {
			if (!player) error(403, 'Only players vote');
			const photo = s.photos.find((p) => p.id === body.photoId);
			if (!photo || photo.playerId === player.id) error(400, 'You can\'t vote on that photo');
			await db.from('votes').upsert({ photo_id: photo.id, player_id: player.id, game_id: s.game.id, approve: !!body.approve });
			break;
		}
		case 'challenge': {
			if (!player) error(403, 'Only players can challenge');
			if (!s.game.hostPlays) error(403, 'The host and the AI judge this game');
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
			const text = await hostLine(s.game.characterId, s.game.rating, 'time_warning', { ...hostContext(s), minutes: body.minutes });
			await db.from('host_lines').insert({ game_id: s.game.id, event: 'time_warning', text });
			break;
		}
		case 'wave': {
			if (s.game.status !== 'live') error(400, 'The hunt isn\'t running');
			const res = openWave(s.game, Number(body.wave), body.host ? 'host' : 'time', now.getTime());
			if (!res) break; // not due yet, already out, or out of order
			await db.from('games').update({ prompts: res.prompts }).eq('id', s.game.id);
			const text = await hostLine(s.game.characterId, s.game.rating, 'prompt_drop', { ...hostContext(s), prompt: waveLine(res.opened, batchLabel(s.game, Number(body.wave)) ?? undefined, !!s.game.drops) });
			await db.from('host_lines').insert({ game_id: s.game.id, event: 'prompt_drop', text });
			break;
		}
		case 'remove': {
			const photo = s.photos.find((p) => p.id === body.photoId);
			if (!photo) error(404, 'Photo not found');
			await db.from('photos').delete().eq('id', photo.id).eq('game_id', s.game.id); // votes and favorites cascade
			await deletePhotoFiles(s.game.id, [photo.key, photo.originalKey]).catch(() => {});
			break;
		}
		case 'unlock': {
			if (s.game.status !== 'live') error(400, 'The hunt isn\'t running');
			const pos = Number.isFinite(body.lat) && Number.isFinite(body.lng) ? { lat: body.lat!, lng: body.lng! } : null;
			if (!body.host && !pos) error(400, 'Location needed');
			const res = openRoutePrompt(s.game, body.promptId, body.host ? 'host' : { near: pos! }, now.getTime());
			if (!res) break; // already open, not a route prompt, or not close enough yet
			// Prototype: last write wins if two phones open prompts at the same moment.
			await db.from('games').update({ prompts: res.prompts }).eq('id', s.game.id);
			const text = await hostLine(s.game.characterId, s.game.rating, 'prompt_drop', { ...hostContext(s), prompt: res.opened.text, place: res.opened.place?.name });
			await db.from('host_lines').insert({ game_id: s.game.id, event: 'prompt_drop', text });
			break;
		}
		default:
			error(400, 'Unknown action');
	}
	void isHost;
	const after = await settle(s);
	return json({ snapshot: after });
};
