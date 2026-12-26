// Decides which host-character events a change in the game deserves. Shared by
// the mock backend and the server so both narrate the same way.
import { occasions } from './config';
import { scoreboard } from './rules';
import type { GameSnapshot, HostEvent } from './types';

type Vars = Record<string, string | number | undefined>;

/** Is this game about hockey? The announcer only uses hockey talk when it is. */
export function isHockeyGame(s: GameSnapshot): boolean {
	const g = s.game;
	const text = `${g.title} ${g.destination?.name ?? ''} ${g.destination?.kind ?? ''}`.toLowerCase();
	return g.packs.includes('hockey') || /hockey|\brink\b|ice arena/.test(text);
}

/** What a host should know about the game for any line: occasion, place, score, time, and its own recent lines. */
export function hostContext(s: GameSnapshot, now = Date.now()): Vars {
	const board = scoreboard(s);
	const [a, b] = board;
	const leaderOn = a && a.total > 0;
	return {
		occasion: occasions.find((o) => o.id === s.game.occasion)?.label,
		venue: s.game.destination?.name,
		leader: leaderOn ? a.nickname : undefined,
		gap: leaderOn && b ? a.total - b.total : undefined,
		minutesLeft: s.game.endsAt && s.game.status === 'live' ? Math.max(0, Math.ceil((s.game.endsAt - now) / 60000)) : undefined,
		hockey: isHockeyGame(s) ? 'yes' : undefined,
		recent: s.lines.slice(-3).map((l) => l.text.split('\n')[0]).join(' | ') || undefined
	};
}

/** Extra facts for the end-of-game recap. */
function recapFacts(s: GameSnapshot): Vars {
	const board = scoreboard(s);
	const votes = new Map<string, number>();
	for (const f of s.favorites) votes.set(f.photoId, (votes.get(f.photoId) ?? 0) + 1);
	const fav = [...votes.entries()].sort((x, y) => y[1] - x[1])[0];
	const favPhoto = fav ? s.photos.find((p) => p.id === fav[0]) : undefined;
	const promptText = (id: string) => s.game.prompts.find((p) => p.id === id)?.text;
	return {
		podium: board.slice(0, 3).map((r) => `${r.nickname} ${r.total}`).join(', ') || undefined,
		photos: s.photos.length,
		favorite: favPhoto ? `${promptText(favPhoto.promptId) ?? 'a photo'} by ${s.players.find((p) => p.id === favPhoto.playerId)?.nickname ?? 'someone'}` : undefined,
		mappedPhotos: s.photos.filter((p) => p.location).length || undefined,
		found: s.game.occasion === 'solo' ? `${new Set(s.photos.filter((p) => p.status === 'pass').map((p) => p.promptId)).size} of ${s.game.prompts.length} places` : undefined,
		rideHome: s.game.occasion === 'night_out' || s.game.rating === '21plus' || s.game.rating === '18plus' ? 'yes' : undefined
	};
}

export interface NarratedEvent {
	event: HostEvent;
	vars: Record<string, string | number | undefined>;
}

export function narrate(before: GameSnapshot | null, after: GameSnapshot): NarratedEvent[] {
	const out: NarratedEvent[] = [];
	const ctx = hostContext(after);
	const nick = (id: string) => after.players.find((p) => p.id === id)?.nickname ?? 'someone';
	const promptText = (id: string) => after.game.prompts.find((p) => p.id === id)?.text ?? '';

	if (before && before.game.status === 'lobby' && after.game.status === 'live') {
		out.push({ event: 'game_start', vars: {} });
		const first = after.game.prompts[0];
		if (first) out.push({ event: 'prompt_drop', vars: { prompt: first.text } });
	}
	if (before && before.game.status !== 'ended' && after.game.status === 'ended') {
		out.push({ event: 'recap', vars: { ...ctx, ...recapFacts(after), leader: scoreboard(after)[0]?.nickname } });
		return out;
	}

	const prev = new Map((before?.photos ?? []).map((p) => [p.id, p.status]));
	for (const p of after.photos) {
		const was = prev.get(p.id);
		if (was === p.status) continue;
		const gp = after.game.prompts.find((x) => x.id === p.promptId);
		const vars = { nickname: nick(p.playerId), prompt: promptText(p.promptId), reason: p.judge?.reason, fact: p.status === 'pass' && gp?.fact && gp.fact.source !== 'Demo' ? gp.fact.text : undefined, factSource: p.status === 'pass' && gp?.fact && gp.fact.source !== 'Demo' ? gp.fact.source : undefined };
		if (p.status === 'pass') out.push({ event: 'photo_pass', vars });
		else if (p.status === 'voting' && was !== 'voting') out.push({ event: 'photo_vote', vars });
		else if (p.status === 'fail') out.push({ event: 'photo_fail', vars });
	}

	if (before && after.game.status === 'live') {
		const a = scoreboard(before)[0];
		const b = scoreboard(after)[0];
		if (b && b.total > 0 && a?.playerId !== b.playerId && b.total > (scoreboard(after)[1]?.total ?? 0)) {
			out.push({ event: 'lead_change', vars: { leader: b.nickname } });
		}
	}
	// Keep the feed calm: when a pass also takes the lead, the lead line says it all.
	const lead = out.find((e) => e.event === 'lead_change');
	const calm = lead ? out.filter((e) => !(e.event === 'photo_pass' && e.vars.nickname === lead.vars.leader)) : out;
	// at most two lines per change, each with the game context
	return calm.slice(0, 2).map((e) => ({ event: e.event, vars: { ...ctx, ...e.vars } }));
}
