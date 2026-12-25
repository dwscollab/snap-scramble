// Decides which host-character events a change in the game deserves. Shared by
// the mock backend and the server so both narrate the same way.
import { scoreboard } from './rules';
import type { GameSnapshot, HostEvent } from './types';

export interface NarratedEvent {
	event: HostEvent;
	vars: Record<string, string | number | undefined>;
}

export function narrate(before: GameSnapshot | null, after: GameSnapshot): NarratedEvent[] {
	const out: NarratedEvent[] = [];
	const nick = (id: string) => after.players.find((p) => p.id === id)?.nickname ?? 'someone';
	const promptText = (id: string) => after.game.prompts.find((p) => p.id === id)?.text ?? '';

	if (before && before.game.status === 'lobby' && after.game.status === 'live') {
		out.push({ event: 'game_start', vars: {} });
		const first = after.game.prompts[0];
		if (first) out.push({ event: 'prompt_drop', vars: { prompt: first.text } });
	}
	if (before && before.game.status !== 'ended' && after.game.status === 'ended') {
		out.push({ event: 'recap', vars: { leader: scoreboard(after)[0]?.nickname } });
		return out;
	}

	const prev = new Map((before?.photos ?? []).map((p) => [p.id, p.status]));
	for (const p of after.photos) {
		const was = prev.get(p.id);
		if (was === p.status) continue;
		const vars = { nickname: nick(p.playerId), prompt: promptText(p.promptId), reason: p.judge?.reason };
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
	// keep the feed calm: at most two lines per change
	return out.slice(0, 2);
}
