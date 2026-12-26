import { describe, expect, it, vi } from 'vitest';
import { tuning } from './config';
import { buildPromptList, swapPrompt } from './promptlist';
import {
	decodePolyline,
	demoRoute,
	encodePolyline,
	isLocked,
	kmAhead,
	milesLabel,
	nearLabel,
	openRoutePrompt,
	pathLengthKm,
	pickSpots,
	pointAlong,
	projectOnPath,
	routePromptCount,
	shouldUnlock
} from './route';
import type { GameSettings, Place } from './types';

const start: Place = { name: 'Home', lat: 36.6, lng: -121.89, radiusKm: 1 };
const arena: Place = { name: 'Arena', lat: 37.33, lng: -121.9, radiusKm: 1.5 };
const trip = demoRoute(start, arena);
const settings: GameSettings = {
	title: 'Road trip',
	occasion: 'road_trip',
	rating: 'family',
	packs: ['car', 'hockey'],
	promptCount: 12,
	timerMinutes: null,
	hostPlays: true,
	judging: 'ai_votes',
	characterId: 'ranger',
	destination: arena,
	route: trip,
	afterDark: false
};

describe('route shapes', () => {
	it('decodes Google\'s documented sample polyline', () => {
		expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
			[38.5, -120.2],
			[40.7, -120.95],
			[43.252, -126.453]
		]);
	});
	it('round-trips through encode and decode', () => {
		const back = decodePolyline(encodePolyline(trip.path));
		expect(back.length).toBe(trip.path.length);
		back.forEach(([la, ln], i) => {
			expect(la).toBeCloseTo(trip.path[i][0], 4);
			expect(ln).toBeCloseTo(trip.path[i][1], 4);
		});
	});
	it('measures how far along the road a point is', () => {
		const total = pathLengthKm(trip.path);
		const mid = pointAlong(trip.path, total / 2);
		const where = projectOnPath(trip.path, mid);
		expect(where.alongKm).toBeCloseTo(total / 2, 0);
		expect(where.offKm).toBeLessThan(0.2);
	});
});

describe('spots along the drive', () => {
	it('the demo drive has made-up places, marked as demo, spread out in order', () => {
		expect(trip.spots.length).toBeGreaterThanOrEqual(4);
		expect(trip.spots.every((s) => /\(demo/.test(s.name))).toBe(true);
		const along = trip.spots.map((s) => s.alongKm);
		expect([...along].sort((a, b) => a - b)).toEqual(along);
	});
	it('skips detours, repeats and the very start and end', () => {
		const total = pathLengthKm(trip.path);
		const onRoad = (f: number) => pointAlong(trip.path, total * f);
		const picks = pickSpots(trip.path, [
			{ name: 'Too early', kind: 'town', ...onRoad(0.02) },
			{ name: 'Good town', kind: 'town', ...onRoad(0.3) },
			{ name: 'good town', kind: 'town', ...onRoad(0.31) },
			{ name: 'Far away', kind: 'landmark', lat: onRoad(0.5).lat, lng: onRoad(0.5).lng + 0.5 },
			{ name: 'Good landmark', kind: 'landmark', ...onRoad(0.6) },
			{ name: 'Too late', kind: 'town', ...onRoad(0.97) }
		]);
		expect(picks.map((p) => p.name)).toEqual(['Good town', 'Good landmark']);
		expect(picks[0].radiusKm).toBe(tuning.townRadiusKm);
		expect(picks[1].radiusKm).toBe(tuning.landmarkRadiusKm);
	});
});

describe('route prompts in a game', () => {
	it('takes about a third of the list, earliest spots first, all locked', () => {
		const list = buildPromptList(settings, () => 0.3);
		const route = list.filter((p) => typeof p.alongKm === 'number');
		expect(list.length).toBe(12);
		expect(route.length).toBe(routePromptCount(settings));
		expect(route.length).toBe(4);
		expect(route.every(isLocked)).toBe(true);
		expect(route.every((p) => p.place && p.text.split(/\s+/).length <= 15)).toBe(true);
		// no "(demo town)" in the prompt wording
		expect(route.some((p) => /demo/.test(p.text))).toBe(false);
	});
	it('no route, or not a road trip: no route prompts', () => {
		expect(routePromptCount({ ...settings, route: null })).toBe(0);
		expect(routePromptCount({ ...settings, occasion: 'party' })).toBe(0);
		expect(buildPromptList({ ...settings, route: null }).some((p) => typeof p.alongKm === 'number')).toBe(false);
	});
	it('drive-by prompts are for passengers; the stop one says "at a stop"', () => {
		const list = buildPromptList(settings);
		for (const p of list.filter((x) => typeof x.alongKm === 'number')) {
			if (!p.passengersOnly) expect(p.text).toMatch(/at a stop/);
		}
	});
	it('swapping a route prompt keeps it at the same place', () => {
		const list = buildPromptList(settings);
		const target = list.find((p) => typeof p.alongKm === 'number')!;
		const after = swapPrompt(settings, list, target.id);
		const swapped = after[list.indexOf(target)];
		expect(swapped.place?.name).toBe(target.place?.name);
		expect(swapped.alongKm).toBe(target.alongKm);
	});
	it('opens when someone gets close, not before; the host can open it any time', () => {
		const prompts = buildPromptList(settings);
		const game = { prompts, route: trip };
		const p = prompts.find(isLocked)!;
		const near = { lat: p.place!.lat + 0.02, lng: p.place!.lng };
		expect(shouldUnlock(p, start, trip)).toBe(false);
		expect(openRoutePrompt(game, p.id, { near: start })).toBeNull();
		expect(shouldUnlock(p, near, trip)).toBe(true);
		const res = openRoutePrompt(game, p.id, { near }, 1000)!;
		expect(res.opened.unlockedAt).toBe(1000);
		expect(res.opened.unlockedBy).toBe('near');
		expect(isLocked(res.prompts.find((x) => x.id === p.id)!)).toBe(false);
		// already open: nothing to do
		expect(openRoutePrompt({ ...game, prompts: res.prompts }, p.id, 'host')).toBeNull();
		const byHost = openRoutePrompt(game, p.id, 'host')!;
		expect(byHost.opened.unlockedBy).toBe('host');
	});
	it('also opens once you\'re past it along the road', () => {
		const prompts = buildPromptList(settings);
		const p = prompts.find(isLocked)!;
		const past = pointAlong(trip.path, (p.alongKm ?? 0) + 30);
		expect(shouldUnlock(p, past, trip)).toBe(true);
	});
	it('says how far ahead in miles', () => {
		const p = buildPromptList(settings).find(isLocked)!;
		const ahead = kmAhead(p, start, trip)!;
		expect(ahead).toBeCloseTo(p.alongKm!, 0);
		expect(milesLabel(16.1)).toBe('10 miles');
		expect(milesLabel(0.5)).toBe('under a mile');
		expect(milesLabel(1.61)).toBe('1 mile');
		expect(nearLabel(0.4)).toBe('a quarter mile');
		expect(nearLabel(1.5)).toBe('1 mile');
	});
});

describe('route prompts in the demo backend', () => {
	it('blocks photos for a locked prompt until it opens', async () => {
		const g = globalThis as unknown as Record<string, unknown>;
		g.addEventListener ??= () => {};
		g.removeEventListener ??= () => {};
		vi.spyOn(Math, 'random').mockReturnValue(0.1);
		const { createMockBackend } = await import('$lib/services/mock-backend');
		const b = createMockBackend();
		const prompts = buildPromptList(settings);
		const { gameId, playerId } = await b.createGame(settings, prompts, { nickname: 'Dad', preset: 'golden' });
		await b.start(gameId);
		const p = prompts.find(isLocked)!;
		const img = new Blob(['x'], { type: 'image/jpeg' });
		const shot = { playerId, promptId: p.id, image: img, original: img, judgeImage: '', preset: 'golden' as const, location: null };
		await expect(b.submitPhoto(gameId, shot)).rejects.toThrow(/opens when you get close/);
		await b.unlockPrompt(gameId, p.id, { near: start }); // too far: stays locked
		expect(isLocked((await b.load(gameId))!.game.prompts.find((x) => x.id === p.id)!)).toBe(true);
		await b.unlockPrompt(gameId, p.id, { near: { lat: p.place!.lat, lng: p.place!.lng } });
		const s = (await b.load(gameId))!;
		expect(isLocked(s.game.prompts.find((x) => x.id === p.id)!)).toBe(false);
		expect(s.lines.some((l) => l.event === 'prompt_drop')).toBe(true);
		await expect(b.submitPhoto(gameId, shot)).resolves.toBeTruthy();
		vi.restoreAllMocks();
	});
});
