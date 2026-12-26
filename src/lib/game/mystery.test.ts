import { describe, expect, it } from 'vitest';
import { asMystery, placeLabel } from './mystery';
import { soloPrompts } from './solo';
import { routePrompts } from './route';
import type { GameSettings, RouteSpot } from './types';

const places = Array.from({ length: 10 }, (_, i) => ({ name: `Spot ${i}`, lat: 37.3 + i / 100, lng: -121.9, kind: 'Tourist attraction', km: 0.2 + i / 3 }));

describe('mystery spots', () => {
	it('solo lists get one or two, with the name kept out of the text', () => {
		const s = { occasion: 'solo', explore: { center: { lat: 37.3, lng: -121.9 }, radiusKm: 3, places }, promptCount: 8, rating: 'family', title: 'Afternoon out' } as Pick<GameSettings, 'occasion' | 'explore' | 'promptCount' | 'rating' | 'title'>;
		const m = soloPrompts(s).filter((p) => p.mystery);
		expect(m.length).toBe(2);
		for (const p of m) {
			expect(p.place).toBeTruthy();
			expect(p.text).not.toContain(p.place!.name);
			expect(p.text).toMatch(/selfie/);
			expect(p.involvesPeople).toBe(true);
			expect(placeLabel(p)).toBe('Mystery spot');
			expect(placeLabel(p, true)).toBe(p.place!.name);
		}
	});
	it('road trips get one mystery stop at a landmark, not a town', () => {
		const spots: RouteSpot[] = Array.from({ length: 6 }, (_, i) => ({ name: `Stop ${i}`, lat: 37 + i / 10, lng: -121, radiusKm: 1, alongKm: 20 * i, kind: i % 2 ? 'landmark' : 'town' }) as RouteSpot);
		const list = routePrompts({ occasion: 'road_trip', route: { spots } as GameSettings['route'], promptCount: 30, rating: 'family' });
		const m = list.filter((p) => p.mystery);
		expect(m.length).toBe(1);
		expect(m[0].place!.name).toMatch(/Stop (1|3)/);
		expect(placeLabel(m[0])).toBe('Mystery stop');
	});
	it('never makes an easy prompt out of a mystery', () => {
		const p = asMystery({ id: 'x', text: 'A', rating: 'family', occasions: ['solo'], type: 'object', difficulty: 'easy', source: 'library', pack: 'solo', place: { name: 'P', lat: 0, lng: 0, radiusKm: 0.4 }, points: 10 });
		expect(p.difficulty).toBe('medium');
		expect(p.id).toBe('x-m');
	});
});

describe('adult solo outings', () => {
	it('mix real places with solo adult prompts and skip group wording', async () => {
		const { buildPromptList, fitsSolo } = await import('./promptlist');
		const s = { occasion: 'solo', explore: { center: { lat: 37.3, lng: -121.9 }, radiusKm: 3, places }, promptCount: 8, rating: '21plus', title: 'Night out', packs: ['solo21', 'pride21', 'wild21'], destination: null } as unknown as GameSettings;
		const list = buildPromptList(s, () => 0.3);
		expect(list.length).toBe(8);
		expect(list.filter((p) => p.place).length).toBe(4);
		expect(list.some((p) => p.pack === 'solo21' || p.pack === 'pride21' || p.pack === 'wild21')).toBe(true);
		for (const p of list.filter((x) => !x.place)) expect(fitsSolo(p)).toBe(true);
	});
});
