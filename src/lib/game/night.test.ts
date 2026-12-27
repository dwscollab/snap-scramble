import { describe, expect, it } from 'vitest';
import { buildPromptList } from './promptlist';
import { isLocked } from './route';
import { photoView, resolvePhoto } from './rules';
import { assignWaves, nextWave, openWave } from './waves';
import { venueName, venuePrompts } from './venue';
import type { Game, GameSettings, Photo, Player } from './types';

const bar = { name: 'The Rusty Anchor', lat: 37.8, lng: -122.4, radiusKm: 1.5, kind: 'Bar', area: 'North Beach' };
const settings: GameSettings = {
	title: 'Night out', occasion: 'night_out', rating: '21plus', packs: ['bar'], promptCount: 24, timerMinutes: null,
	hostPlays: true, judging: 'ai_votes', characterId: 'bartender', destination: bar, allNight: true, afterDark: true
};

describe('night out at a place', () => {
	it('sets a few prompts at the venue, named the way people say it', () => {
		const v = venuePrompts(settings);
		expect(v.length).toBe(4);
		expect(v.every((p) => p.place?.name === bar.name && p.text.includes('The Rusty Anchor'))).toBe(true);
		expect(venueName('Joe\'s (demo location)')).toBe('Joe\'s');
		expect(buildPromptList(settings).filter((p) => p.pack === 'venue').length).toBe(4);
		expect(venuePrompts({ ...settings, destination: null }).length).toBe(0);
	});
});

describe('all-night waves', () => {
	const list = assignWaves(buildPromptList(settings));
	const game = { prompts: list, startedAt: 0 };
	it('opens 6, drops the rest in waves of 4, and the last wave counts double', () => {
		expect(list.filter((p) => !isLocked(p)).length).toBe(6);
		expect(nextWave(list)).toBe(1);
		const last = list.filter((p) => p.lastCall);
		expect(last.length).toBeGreaterThan(0);
		expect(last.every((p) => p.wave === Math.max(...list.map((x) => x.wave ?? 0)))).toBe(true);
		expect(last[0].points).toBe({ easy: 20, medium: 40, hard: 60 }[last[0].difficulty]);
		// assigning twice doesn't double again
		expect(assignWaves(list).find((p) => p.lastCall)!.points).toBe(last[0].points);
	});
	it('drops a wave only once it is due, or when the host says so, in order', () => {
		expect(openWave(game, 1, 'time', 10 * 60_000)).toBeNull();
		expect(openWave(game, 2, 'host', 0)).toBeNull();
		const w1 = openWave(game, 1, 'time', 31 * 60_000)!;
		expect(w1.opened.length).toBe(4);
		expect(nextWave(w1.prompts)).toBe(2);
		expect(openWave({ ...game, prompts: w1.prompts }, 2, 'host', 31 * 60_000)!.opened.length).toBe(4);
	});
});

describe('photos the judge flags for nudity', () => {
	const g = { rating: '21plus', hostPlays: true, judging: 'ai_votes' } as Game;
	const players = [{ id: 'h', isHost: true }, { id: 'a', isHost: false }, { id: 'b', isHost: false }] as Player[];
	const photo = { id: 'x', playerId: 'a', judge: { verdict: 'unsure', reason: '', sensitive: true }, hostRuling: null, placeCheck: null, challenged: false } as unknown as Photo;
	it('go to the host and stay in the game', () => {
		expect(resolvePhoto(photo, [], players, g)).toBe('host');
		expect(resolvePhoto({ ...photo, hostRuling: 'pass' }, [], players, g)).toBe('pass');
		// the playing host's own photo: the group votes instead
		expect(resolvePhoto({ ...photo, playerId: 'h' }, [], players, g)).toBe('voting');
	});
	it('are blurred in adult games, hidden in family games until the host keeps them', () => {
		expect(photoView(photo, g, 'b', false)).toBe('blur');
		expect(photoView(photo, g, 'a', false)).toBe('blur');
		const fam = { rating: 'family' } as Game;
		expect(photoView(photo, fam, 'b', false)).toBe('hidden');
		expect(photoView(photo, fam, 'h', true)).toBe('blur');
		expect(photoView({ ...photo, hostRuling: 'pass' }, fam, 'b', false)).toBe('blur');
	});
	it('stay covered until the judge answers, so nothing flashes', () => {
		const waiting = { ...photo, judge: null, createdAt: 1000 } as unknown as Photo;
		expect(photoView(waiting, g, 'b', false, 2000)).toBe('checking');
		expect(photoView(waiting, g, 'a', false, 2000)).toBe('checking');
		const fam = { rating: 'family' } as Game;
		expect(photoView(waiting, fam, 'b', false, 2000)).toBe('hidden');
		expect(photoView(waiting, fam, 'a', false, 2000)).toBe('checking');
		expect(photoView({ ...waiting, placeCheck: 'out' } as Photo, fam, 'b', false, 2000)).toBe('show');
		expect(photoView(waiting, g, 'b', false, 1000 + 4 * 60_000)).toBe('blur');
		expect(photoView({ ...photo, judge: { verdict: 'pass', reason: '' } } as Photo, fam, 'b', false)).toBe('show');
	});
});
