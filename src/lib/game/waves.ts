// All-night games (night out and party): a long, open-ended hunt. A first batch is
// open from the start, then a new wave drops every so often (any phone in the game
// can drop it once it's due, the host any time), and the last wave is "last call",
// worth double. Pure; unit tested.
import { tuning } from './config';
import type { Game, GamePrompt, WeekendSchedule } from './types';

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

/** Weekend apart: split the list into batches; batch 1 opens at Start and the last counts double. */
export function assignBatches(list: GamePrompt[], batches = tuning.weekend.batches): GamePrompt[] {
	const size = Math.ceil(list.length / batches) || 1;
	const last = Math.min(batches, Math.ceil(list.length / size)) - 1;
	return list.map((p, i) => {
		const wave = Math.floor(i / size);
		const lastCall = last > 0 && wave === last;
		const points = tuning.points[p.difficulty] * (lastCall ? tuning.weekend.lastMultiplier : 1);
		const base: GamePrompt = { ...p, wave, points, unlockedAt: wave === 0 ? (p.unlockedAt ?? null) : null, lastCall: undefined };
		return lastCall ? { ...base, lastCall: true } : base;
	});
}

/** The default weekend: Saturday and Sunday morning batches, ending Sunday night, in the phone's own time zone. */
export function defaultWeekend(now = new Date()): WeekendSchedule {
	const W = tuning.weekend;
	const day = now.getDay(); // 0 Sunday .. 6 Saturday
	let toSat = day === 0 ? 6 : 6 - day;
	// Already past Saturday's batch time: plan for next weekend.
	if (toSat === 0 && now.getHours() >= W.saturdayHour) toSat = 7;
	const at = (addDays: number, hour: number) => {
		const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + addDays, hour, 0, 0, 0);
		return d.getTime();
	};
	return { batchAt: [at(toSat, W.saturdayHour), at(toSat + 1, W.sundayHour)], labels: ['Saturday morning', 'Sunday morning'], endAt: at(toSat + 1, W.endHour) };
}

/** Is a weekend schedule usable: batches in order, all before the end, and the end still ahead? */
export function scheduleProblem(s: WeekendSchedule, now = Date.now()): string | null {
	if (s.endAt <= now) return 'The end time has already passed.';
	for (let i = 0; i < s.batchAt.length; i++) {
		if (!Number.isFinite(s.batchAt[i])) return 'Pick a time for each batch.';
		if (i > 0 && s.batchAt[i] <= s.batchAt[i - 1]) return 'Batches need to be in order.';
		if (s.batchAt[i] >= s.endAt) return 'Every batch needs to open before the game ends.';
	}
	return null;
}

/** What the host character announces when a wave drops. */
export function waveLine(opened: GamePrompt[], label?: string): string {
	const last = opened.some((p) => p.lastCall);
	if (label) return `the ${label} batch: ${opened.length} prompts${last ? ', double points' : ''}`;
	return last ? `last call: ${opened.length} prompts, double points` : `a new wave of ${opened.length} prompts`;
}

/** The name of a weekend batch, like "Saturday morning", or null outside weekend games. */
export function batchLabel(game: Pick<Game, 'schedule'>, wave: number): string | null {
	return game.schedule?.labels[wave - 1] ?? null;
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
export function waveDueAt(game: Pick<Game, 'startedAt' | 'schedule'>, wave: number): number | null {
	if (game.schedule) return game.schedule.batchAt[wave - 1] ?? null;
	return game.startedAt != null ? game.startedAt + wave * W.waveMinutes * 60_000 : null;
}

/**
 * Drop a wave: by time (only once it's due) or by the host (any time). Waves drop
 * in order. Returns the new prompts and how many opened, or null if nothing to do.
 */
export function openWave(game: Pick<Game, 'prompts' | 'startedAt' | 'schedule'>, wave: number, how: 'time' | 'host', now = Date.now()): { prompts: GamePrompt[]; opened: GamePrompt[] } | null {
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
