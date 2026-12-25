// End-to-end run of the local (mock) backend: create, join, play, vote, favorites, recap.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { buildPromptList } from '$lib/game/promptlist';
import { scoreboard } from '$lib/game/rules';
import type { GameSettings } from '$lib/game/types';

beforeAll(() => {
	const g = globalThis as unknown as Record<string, unknown>;
	g.addEventListener ??= () => {};
	g.removeEventListener ??= () => {};
});

const settings: GameSettings = {
	title: 'Hockey road trip',
	occasion: 'road_trip',
	rating: 'family',
	packs: ['car', 'hockey'],
	promptCount: 8,
	timerMinutes: 30,
	hostPlays: true,
	judging: 'ai_votes',
	characterId: 'ranger',
	destination: { name: 'Arena', lat: 37.33, lng: -121.9, radiusKm: 1.5 },
	afterDark: false
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('mock backend', () => {
	it('runs a whole game on one device', async () => {
		vi.spyOn(Math, 'random').mockReturnValue(0.1); // demo judge: pass
		const { createMockBackend } = await import('./mock-backend');
		const b = createMockBackend();
		const prompts = buildPromptList(settings);
		const { gameId, code, playerId: host } = await b.createGame(settings, prompts, { nickname: 'Dad', preset: 'golden' });
		expect(code).toMatch(/^[A-Z0-9]{5}$/);
		expect((await b.findByCode(code))?.gameId).toBe(gameId);

		const { playerId: kid } = await b.joinGame(gameId, { nickname: 'Jude', preset: 'vivid', consent: false });
		await b.addDemoPlayers!(gameId, 2);
		let s = (await b.load(gameId))!;
		expect(s.players).toHaveLength(4);

		await b.start(gameId);
		await wait(50);
		s = (await b.load(gameId))!;
		expect(s.game.status).toBe('live');
		expect(s.game.endsAt).toBeGreaterThan(Date.now());
		expect(s.lines.map((l) => l.event)).toContain('game_start');

		// an anywhere prompt, posted with a location
		const easy = s.game.prompts.find((p) => !p.place)!;
		const img = new Blob([new Uint8Array([0xff, 0xd8, 1, 2, 3])], { type: 'image/jpeg' });
		const photo = await b.submitPhoto(gameId, { playerId: kid, promptId: easy.id, image: img, original: img, judgeImage: '', preset: 'vivid', location: { lat: 37.0, lng: -121.9, accuracy: 10, source: 'gps', at: Date.now() } });
		expect(photo.status).toBe('judging');
		await wait(2200); // demo judge delay
		s = (await b.load(gameId))!;
		expect(s.photos[0].status).toBe('pass');
		expect(scoreboard(s)[0].nickname).toBe('Jude');

		// stored photos are encrypted and come back readable
		const url = await b.photoUrl(gameId, photo.key);
		expect(url).toMatch(/^blob:/);

		// a place prompt shot far away fails without judging
		const place = s.game.prompts.find((p) => p.place);
		if (place) {
			const far = await b.submitPhoto(gameId, { playerId: host, promptId: place.id, image: img, original: img, judgeImage: '', preset: 'golden', location: { lat: 36.0, lng: -120.0, accuracy: 10, source: 'gps', at: Date.now() } });
			expect(far.placeCheck).toBe('out');
			expect((await b.load(gameId))!.photos.find((p) => p.id === far.id)!.status).toBe('fail');
		}

		// challenge -> vote -> majority no
		await b.challenge(gameId, photo.id, host);
		s = (await b.load(gameId))!;
		expect(s.photos.find((p) => p.id === photo.id)!.status).toBe('voting');
		const voters = s.players.filter((p) => p.id !== kid);
		for (const v of voters.slice(0, 2)) await b.vote(gameId, photo.id, v.id, false);
		s = (await b.load(gameId))!;
		expect(s.photos.find((p) => p.id === photo.id)!.status).toBe('fail');

		// no location -> posts, no pin
		const other = s.game.prompts.filter((p) => !p.place)[1];
		const nolocation = await b.submitPhoto(gameId, { playerId: host, promptId: other.id, image: img, original: img, judgeImage: '', preset: 'golden', location: null });
		expect(nolocation.location).toBeNull();
		expect(nolocation.placeName).toBeNull();
		await wait(2200);

		await b.end(gameId);
		s = (await b.load(gameId))!;
		expect(s.game.status).toBe('favorites');
		await b.toggleFavorite(gameId, kid, nolocation.id);
		await b.finish(gameId);
		await wait(50);
		s = (await b.load(gameId))!;
		expect(s.game.status).toBe('ended');
		expect(s.favorites).toHaveLength(1);
		expect(s.lines.some((l) => l.event === 'recap')).toBe(true);
		vi.restoreAllMocks();
	}, 20000);

	it('refuses an adult game join without the player\'s own confirmation', async () => {
		const { createMockBackend } = await import('./mock-backend');
		const b = createMockBackend();
		const { gameId } = await b.createGame({ ...settings, rating: '18plus', afterDark: true, packs: ['afterdark'], occasion: 'night_out' }, buildPromptList({ ...settings, rating: '18plus', afterDark: true, packs: ['afterdark'], occasion: 'night_out', destination: null }), { nickname: 'Host', preset: 'none' });
		await expect(b.joinGame(gameId, { nickname: 'Guest', preset: 'none', consent: false })).rejects.toThrow();
		await expect(b.joinGame(gameId, { nickname: 'Guest', preset: 'none', consent: true })).resolves.toBeTruthy();
	});
});
