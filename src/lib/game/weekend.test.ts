import { describe, expect, it } from 'vitest';
import { assignBatches, batchLabel, defaultWeekend, nextWave, openWave, scheduleProblem, waveDueAt, waveLine } from './waves';
import { buildPromptList } from './promptlist';
import { library } from '$lib/content/prompts';
import type { GamePrompt, GameSettings } from './types';

const list = (n: number): GamePrompt[] =>
	Array.from({ length: n }, (_, i) => ({ id: 'p' + i, text: 'Prompt ' + i, difficulty: 'easy', points: 10 }) as unknown as GamePrompt);

describe('weekend apart', () => {
	it('splits the list into three batches, and the last counts double', () => {
		const out = assignBatches(list(18));
		expect(out.filter((p) => p.wave === 0)).toHaveLength(6);
		expect(out.filter((p) => p.wave === 1)).toHaveLength(6);
		const last = out.filter((p) => p.wave === 2);
		expect(last).toHaveLength(6);
		expect(last.every((p) => p.lastCall && p.points === 20)).toBe(true);
		expect(out.filter((p) => p.wave === 0).every((p) => !p.lastCall && p.points === 10)).toBe(true);
	});

	it('defaults to Saturday and Sunday mornings, ending Sunday night', () => {
		const fri = new Date(2027, 0, 8, 18, 0); // a Friday evening
		const s = defaultWeekend(fri);
		const [sat, sun] = s.batchAt.map((t) => new Date(t));
		expect([sat.getDay(), sat.getHours()]).toEqual([6, 9]);
		expect([sun.getDay(), sun.getHours()]).toEqual([0, 9]);
		expect(new Date(s.endAt).getHours()).toBe(21);
		expect(scheduleProblem(s, fri.getTime())).toBeNull();
	});

	it('plans for next weekend once Saturday morning has passed', () => {
		const satNight = new Date(2027, 0, 9, 22, 0);
		const s = defaultWeekend(satNight);
		expect(new Date(s.batchAt[0]).getDate()).toBe(16);
		expect(s.batchAt[0]).toBeGreaterThan(satNight.getTime());
	});

	it('flags batches out of order or after the end', () => {
		const now = 0;
		expect(scheduleProblem({ batchAt: [200, 100], labels: ['a', 'b'], endAt: 300 }, now)).toMatch(/order/);
		expect(scheduleProblem({ batchAt: [100, 400], labels: ['a', 'b'], endAt: 300 }, now)).toMatch(/before the game ends/);
		expect(scheduleProblem({ batchAt: [100, 200], labels: ['a', 'b'], endAt: 300 }, 500)).toMatch(/passed/);
	});

	it('opens each batch at its scheduled time, or early for the host', () => {
		const schedule = { batchAt: [1000, 2000], labels: ['Saturday morning', 'Sunday morning'], endAt: 3000 };
		const game = { prompts: assignBatches(list(9)), startedAt: 0, schedule };
		expect(waveDueAt(game, 1)).toBe(1000);
		expect(openWave(game, 1, 'time', 999)).toBeNull();
		const opened = openWave(game, 1, 'time', 1000)!;
		expect(opened.opened).toHaveLength(3);
		expect(nextWave(opened.prompts)).toBe(2);
		expect(openWave({ ...game, prompts: opened.prompts }, 2, 'host', 1001)).not.toBeNull();
		expect(batchLabel(game, 2)).toBe('Sunday morning');
		expect(waveLine(opened.opened, 'Saturday morning')).toBe('the Saturday morning batch: 3 prompts');
	});

	it('builds a weekend list with prompts that work anywhere', () => {
		const settings = { title: 'W', occasion: 'weekend', rating: 'family', packs: ['weekend', 'town'], promptCount: 18, timerMinutes: null, hostPlays: true, judging: 'ai_votes', characterId: 'dispatch', destination: null, afterDark: false } as GameSettings;
		const out = buildPromptList(settings, () => 0.42);
		expect(out.length).toBe(18);
		expect(out.every((p) => !p.place)).toBe(true);
		expect(library.filter((p) => p.pack === 'weekend').length).toBeGreaterThanOrEqual(30);
	});
});

describe('timed drops', async () => {
	const { assignDrops, openWave, waveDueAt, dropBonusEnds } = await import('./waves');
	const { scoreboard } = await import('./rules');
	const mk = (i: number) => ({ id: `p${i}`, text: `P${i}`, difficulty: 'easy', points: 10, place: null }) as never;
	it('splits prompts into drops, the final drop double, route prompts left out', () => {
		const route = { id: 'r', text: 'R', difficulty: 'easy', points: 10, pack: 'route', alongKm: 5, place: { name: 'x', lat: 0, lng: 0, radiusKm: 1 } } as never;
		const list = assignDrops([mk(0), mk(1), mk(2), route, mk(3), mk(4)], 2);
		expect(list.map((p) => p.wave)).toEqual([0, 0, 1, undefined, 1, 2]);
		expect(list[5]).toMatchObject({ lastCall: true, points: 20 });
		const game = { prompts: list, startedAt: 0, schedule: null, drops: { size: 2, minutes: 15 } } as never;
		expect(waveDueAt(game, 1)).toBe(15 * 60_000);
		expect(openWave(game, 1, 'time', 10 * 60_000)).toBeNull();
		expect(openWave(game, 1, 'time', 15 * 60_000)!.opened.length).toBe(2);
		expect(dropBonusEnds(game, list[0])).toBe(15 * 60_000);
	});
	it('the first good photo before the next drop gets the bonus', () => {
		const prompts = assignDrops([mk(0), mk(1)], 2);
		const game = { prompts, startedAt: 0, drops: { size: 2, minutes: 10 }, hostPlays: true } as never;
		const players = [{ id: 'a', nickname: 'A' }, { id: 'b', nickname: 'B' }] as never[];
		const ph = (id: string, player: string, promptId: string, at: number) => ({ id, playerId: player, promptId, createdAt: at, status: 'pass' });
		const s = { game, players, photos: [ph('1', 'a', 'p0', 60_000), ph('2', 'b', 'p0', 90_000), ph('3', 'b', 'p1', 11 * 60_000)], votes: [], favorites: [], lines: [] } as never;
		const board = scoreboard(s);
		expect(board.find((r) => r.playerId === 'a')!.firstBonus).toBe(10);
		expect(board.find((r) => r.playerId === 'b')!.firstBonus).toBe(0); // p1 came after the window
	});
});
