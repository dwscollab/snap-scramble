// Server side of the Supabase backend: builds snapshots, checks who's asking,
// applies the shared rules after every change, writes host-character lines and
// bumps games.updated_at so every phone's realtime subscription refreshes.
import { error } from '@sveltejs/kit';
import type { User } from '@supabase/supabase-js';
import { narrate } from '$lib/game/narrator';
import { isBooted, resolveAll } from '$lib/game/rules';
import type { Crew } from '$lib/game/types';
import type { Game, GameSnapshot, Photo, Player } from '$lib/game/types';
import { hostLine } from './ai';
import { supabaseAdmin } from './supabase';

const ms = (v: string | null | undefined) => (v ? new Date(v).getTime() : null);

/* eslint-disable @typescript-eslint/no-explicit-any */
export function rowToGame(r: any): Game {
	const s = r.settings ?? {};
	return {
		id: r.id,
		code: r.code,
		hostId: r.host_id,
		title: r.title,
		occasion: r.occasion,
		rating: r.rating,
		packs: s.packs ?? [],
		promptCount: s.promptCount ?? (r.prompts?.length || 12),
		timerMinutes: s.timerMinutes ?? null,
		hostPlays: s.hostPlays ?? true,
		judging: s.judging ?? 'ai_votes',
		characterId: s.characterId ?? 'ranger',
		destination: s.destination ?? null,
		route: s.route ?? null,
		schedule: s.schedule ?? null,
		explore: s.explore ?? null,
		spots: s.spots ?? null,
		afterDark: s.afterDark ?? false,
		allowTeams: s.allowTeams ?? false,
		players: s.players ?? undefined,
		drops: s.drops ?? null,
		about: s.about ?? undefined,
		crew: s.crew ?? undefined,
		status: r.status,
		prompts: r.prompts ?? [],
		createdAt: ms(r.created_at)!,
		startedAt: ms(r.started_at),
		endsAt: ms(r.ends_at),
		endedAt: ms(r.ended_at)
	};
}

function rowToPlayer(r: any): Player {
	return { id: r.id, gameId: r.game_id, nickname: r.nickname, preset: r.preset, isHost: r.is_host, joinedAt: ms(r.joined_at)!, consentAt: ms(r.consent_at) };
}

function rowToPhoto(r: any): Photo {
	return {
		id: r.id,
		gameId: r.game_id,
		playerId: r.player_id,
		promptId: r.prompt_id,
		createdAt: ms(r.created_at)!,
		key: r.storage_key,
		originalKey: r.original_key,
		preset: r.preset,
		location: r.location,
		placeName: r.place_name,
		placeCheck: r.place_check,
		judge: r.judge,
		challenged: r.challenged,
		hostRuling: r.host_ruling,
		status: r.status
	};
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function getSnapshot(gameId: string): Promise<GameSnapshot | null> {
	const db = supabaseAdmin();
	const { data: g } = await db.from('games').select('*').eq('id', gameId).maybeSingle();
	if (!g) return null;
	const [players, photos, votes, favorites, lines] = await Promise.all([
		db.from('players').select('*').eq('game_id', gameId).order('joined_at'),
		db.from('photos').select('*').eq('game_id', gameId).order('created_at'),
		db.from('votes').select('photo_id, player_id, approve').eq('game_id', gameId),
		db.from('favorites').select('photo_id, player_id').eq('game_id', gameId),
		db.from('host_lines').select('*').eq('game_id', gameId).order('created_at', { ascending: false }).limit(60)
	]);
	return {
		game: rowToGame(g),
		players: (players.data ?? []).map(rowToPlayer),
		photos: (photos.data ?? []).map(rowToPhoto),
		votes: (votes.data ?? []).map((v) => ({ photoId: v.photo_id, playerId: v.player_id, approve: v.approve })),
		favorites: (favorites.data ?? []).map((f) => ({ photoId: f.photo_id, playerId: f.player_id })),
		lines: (lines.data ?? []).reverse().map((l) => ({ id: l.id, at: ms(l.created_at)!, event: l.event, text: l.text }))
	};
}

export interface Caller {
	user: User;
	snapshot: GameSnapshot;
	player: Player | null;
	isHost: boolean;
}

/** Load a game and make sure the caller belongs to it. */
export async function requireMember(locals: App.Locals, gameId: string, opts: { host?: boolean } = {}): Promise<Caller> {
	const user = await locals.getUser();
	if (!user) error(401, 'Sign in first');
	const snapshot = await getSnapshot(gameId);
	if (!snapshot) error(404, 'Game not found');
	const isHost = snapshot.game.hostId === user.id;
	const db = supabaseAdmin();
	const { data: pr } = await db.from('players').select('id').eq('game_id', gameId).eq('user_id', user.id).maybeSingle();
	const player = pr ? (snapshot.players.find((p) => p.id === pr.id) ?? null) : null;
	if (!player && !isHost) error(403, 'You are not in this game');
	if (player && isBooted(snapshot.game, player.id)) error(403, 'The host removed you from this game');
	if (opts.host && !isHost) error(403, 'Only the host can do that');
	return { user, snapshot, player, isHost };
}

/** After any write: resolve photo statuses, narrate, and ping phones. */
export async function settle(before: GameSnapshot): Promise<GameSnapshot> {
	const db = supabaseAdmin();
	const gameId = before.game.id;
	const fresh = await getSnapshot(gameId);
	if (!fresh) error(404, 'Game not found');
	const after = resolveAll(fresh);
	const changed = after.photos.filter((p) => fresh.photos.find((x) => x.id === p.id)?.status !== p.status);
	await Promise.all(changed.map((p) => db.from('photos').update({ status: p.status }).eq('id', p.id)));
	const events = narrate(before, after);
	if (events.length) {
		const texts = await Promise.all(events.map((e) => hostLine(after.game.characterId, after.game.rating, e.event, e.vars)));
		await db.from('host_lines').insert(events.map((e, i) => ({ game_id: gameId, event: e.event, text: texts[i] })));
	}
	await db.from('games').update({ updated_at: new Date().toISOString() }).eq('id', gameId);
	return (await getSnapshot(gameId)) ?? after;
}

/**
 * Change a game's teams and roles. They live in games.settings, so two phones changing
 * them at once would overwrite each other: write only if nothing else changed the game
 * since we read it, and try again if it did.
 */
export async function updateCrew(gameId: string, change: (snapshot: GameSnapshot) => Crew): Promise<void> {
	const db = supabaseAdmin();
	for (let tries = 0; tries < 6; tries++) {
		const { data: row } = await db.from('games').select('settings, updated_at').eq('id', gameId).maybeSingle();
		if (!row) error(404, 'Game not found');
		const snap = await getSnapshot(gameId);
		if (!snap) error(404, 'Game not found');
		const crew = change(snap);
		const { data: done } = await db
			.from('games')
			.update({ settings: { ...(row.settings ?? {}), crew }, updated_at: new Date().toISOString() })
			.eq('id', gameId)
			.eq('updated_at', row.updated_at)
			.select('id');
		if (done?.length) return;
		await new Promise((r) => setTimeout(r, 80 + Math.random() * 120));
	}
	error(409, 'Lots happening at once. Try again.');
}
