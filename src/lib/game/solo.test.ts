import { describe, expect, it } from 'vitest';
import { demoPlaces, kmBetween, placeRadiusKm, soloActivity, soloPrompts, suggestable } from './solo';
import { buildPromptList, swapPrompt } from './promptlist';
import { firstSentence, sameName } from '$lib/server/maps';
import type { GameSettings } from './types';

const center = { name: 'Downtown', lat: 37.33, lng: -121.89, radiusKm: 1 };
const settings = (places = demoPlaces(center, 1.6), promptCount = 8): GameSettings =>
	({ title: 'Solo explorer', occasion: 'solo', rating: 'family', packs: ['town', 'nature'], promptCount, timerMinutes: null, hostPlays: true, judging: 'ai_only', characterId: 'guide', destination: null, afterDark: false, explore: { center, radiusKm: 1.6, places } }) as GameSettings;

describe('solo explorer', () => {
	it('makes one prompt per place, near to far, tied to the place', () => {
		const out = soloPrompts(settings());
		expect(out).toHaveLength(8);
		expect(out.every((p) => p.place && p.pack === 'solo' && p.fact?.source === 'Demo')).toBe(true);
		expect(out[0].difficulty).toBe('easy');
	});
	it('tops up from prompts that work anywhere when there are too few places', () => {
		const out = buildPromptList(settings(demoPlaces(center, 1.6).slice(0, 3), 8), () => 0.3);
		expect(out).toHaveLength(8);
		expect(out.filter((p) => p.pack === 'solo')).toHaveLength(3);
		expect(out.filter((p) => p.pack !== 'solo').every((p) => !p.place)).toBe(true);
	});
	it('swaps a place prompt for a different place first, then new wording', () => {
		const s = settings();
		const list = buildPromptList(s);
		const next = swapPrompt(s, list, list[0].id);
		expect(next[0].place?.name).not.toBe(list[0].place?.name);
		expect(list.some((p) => p.place?.name === next[0].place?.name)).toBe(false);
		const all = settings(demoPlaces(center, 1.6), 10);
		const full = buildPromptList(all);
		const reworded = swapPrompt(all, full, full[0].id);
		expect(reworded[0].place?.name).toBe(full[0].place?.name);
		expect(reworded[0].text).not.toBe(full[0].text);
	});
	it('reads the activity from the game name and mixes in activity prompts', () => {
		expect(soloActivity('Mountain biking at the state park').id).toBe('bike');
		expect(soloActivity('Coffee crawl downtown').id).toBe('food');
		expect(soloActivity('Solo explorer').id).toBe('general');
		const s = { ...settings(demoPlaces(center, 1.6, soloActivity('biking'))), title: 'Mountain biking' };
		const out = soloPrompts(s);
		expect(out).toHaveLength(8);
		expect(out.filter((p) => p.pack === 'solo-activity').length).toBeGreaterThanOrEqual(2);
		expect(out.some((p) => /tires|trail|ride/i.test(p.text))).toBe(true);
		expect(soloActivity('biking').types).not.toContain('church');
	});
	it('never suggests religious places unless historic, or mundane ones', () => {
		expect(suggestable(['church', 'place_of_worship'])).toBe(false);
		expect(suggestable(['church', 'historical_landmark'])).toBe(true);
		expect(suggestable(['gas_station'])).toBe(false);
		expect(suggestable(['bakery', 'food'])).toBe(true);
		expect(suggestable(['bar', 'night_club'])).toBe(true);
	});
	it('writes prompts that fit the kind of place', () => {
		const park = soloPrompts(settings([{ name: 'Oak Grove', lat: 37.33, lng: -121.89, kind: 'Park', km: 0.3 }], 1))[0];
		const cafe = soloPrompts(settings([{ name: 'Bean Bar', lat: 37.33, lng: -121.89, kind: 'Cafe', km: 0.3 }], 1))[0];
		expect(park.text).toMatch(/view|sign|tree|picnic|living/i);
		expect(cafe.text).toMatch(/cookbook|order|menu|bite/i);
	});
	it('gives parks a bigger area to count from', () => {
		expect(placeRadiusKm('Park')).toBeGreaterThan(placeRadiusKm('Museum'));
	});
	it('measures distance in km', () => {
		expect(kmBetween({ lat: 37.33, lng: -121.89 }, { lat: 37.34, lng: -121.89 })).toBeCloseTo(1.11, 1);
	});
	it('keeps facts to one sentence and only matches Wikipedia articles with the same name', () => {
		expect(firstSentence('The depot opened in 1912. It closed in 1970.')).toBe('The depot opened in 1912.');
		expect(sameName('Old Town Train Depot', 'Old Town Depot')).toBe(true);
		expect(sameName('Riverside Park', 'Riverside Park (San Jose)')).toBe(true);
		expect(sameName('Riverside Park', 'Saint Joseph Cathedral')).toBe(false);
	});
});

describe('place wording', () => {
	it('does not double up trailhead names and handles names ending in s', async () => {
		const { poss } = await import('./solo');
		expect(poss('Los Osos')).toBe("Los Osos'");
		expect(poss('Montaña de Oro')).toBe("Montaña de Oro's");
		const list = soloPrompts(settings([{ name: 'Juan Bautista de Anza Trailhead', lat: 37.33, lng: -121.89, kind: 'Hiking area', km: 0.3 }], 5));
		expect(list.length).toBeGreaterThan(0);
		for (const p of list) expect(p.text).not.toMatch(/Trailhead's sign or trailhead/);
	});
});

describe('bars on solo outings', () => {
	it('only get 21+ bar prompts in 21+ games', async () => {
		const { soloPrompt } = await import('./solo');
		const bar = { name: 'Dockside Pub', lat: 37.3, lng: -121.9, kind: 'Pub', km: 0.4 };
		expect(soloPrompt(bar, 'family').rating).toBe('family');
		expect(soloPrompt(bar, '21plus').rating).toBe('21plus');
	});
});
