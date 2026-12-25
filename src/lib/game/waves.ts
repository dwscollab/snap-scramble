// All-night games (night out and party): a long, open-ended hunt. A first batch is
// open from the start, then a new wave drops every so often (any phone in the game
// can drop it once it's due, the host any time), and the last wave is "last call",
// worth double. Pure; unit tested.
import { tuning } from './config';
import type { Game, GamePrompt } from './types';

const W = tuning.allNight;

/** Put a prompt list into waves; the last wave counts double. */
export function assignWaves(list: GamePrompt[]): GamePrompt[] {
	const waveOf = (i: number) => (i < W.firstWave ? 0 : 1 + Math.floor((i - W.firstWave) / W.waveSize));
	const last = waveOf(list.length - 1);
	return list.map((p, i) => {
		const wave = waveOf(i);
		const lastCall = last > 0 && wave === last;
		const points = tuning.points[p.difficulty] * (lastCall ? W.lastCallMultiplier : 1);
		const base: GamePrompt = { ...p, wave, points, unlockedAt: wave === 0 ? (p.unlockedAt ?? null) : null, lastCall: undefined };
		return lastCall ? { ...base, lastCall: true } : base;
	});
}

/** What the host character announces when a wave drops. */
export function waveLine(opened: GamePrompt[]): string {
	const last = opened.some((p) => p.lastCall);
	return last ? `last call: ${opened.length} prompts, double points` : `a new wave of ${opened.length} prompts`;
}

export function waveCount(prompts: GamePrompt[]): number {
	return prompts.reduce((m, p) => Math.max(m, p.wave ?? 0), 0);
}

/** The next wave that hasn't dropped yet, or null when all are out. */
export function nextWave(prompts: GamePrompt[]): number | null {
	const waiting = prompts.filter((p) => (p.wave ?? 0) > 0 && !p.unlockedAt).map((p) => p.wave!);
	return waiting.length ? Math.min(...waiting) : null;
}

/** When a wave is due, counted from the start of the hunt. */
export function waveDueAt(game: Pick<Game, 'startedAt'>, wave: number): number | null {
	return game.startedAt != null ? game.startedAt + wave * W.waveMinutes * 60_000 : null;
}

/**
 * Drop a wave: by time (only once it's due) or by the host (any time). Waves drop
 * in order. Returns the new prompts and how many opened, or null if nothing to do.
 */
export function openWave(game: Pick<Game, 'prompts' | 'startedAt'>, wave: number, how: 'time' | 'host', now = Date.now()): { prompts: GamePrompt[]; opened: GamePrompt[] } | null {
	if (nextWave(game.prompts) !== wave) return null;
	const due = waveDueAt(game, wave);
	if (how === 'time' && (due === null || now < due)) return null;
	const opened: GamePrompt[] = [];
	const prompts = game.prompts.map((p) => {
		if (p.wave !== wave || p.unlockedAt) return p;
		const o = { ...p, unlockedAt: now, unlockedBy: how };
		opened.push(o);
		return o;
	});
	return opened.length ? { prompts, opened } : null;
}
