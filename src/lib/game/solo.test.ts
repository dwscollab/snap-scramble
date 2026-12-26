import { describe, expect, it } from 'vitest';
import { demoPlaces, kmBetween, placeRadiusKm, soloPrompts } from './solo';
import { buildPromptList, swapPrompt } from './promptlist';
import { firstSentence, sameName } from '$lib/server/maps';
import type { GameSettings } from './types';

const center = { name: 'Downtown', lat: 37.33, lng: -121.89, radiusKm: 1 };
const settings = (places = demoPlaces(center, 1.6), promptCount = 8): GameSettings =>
	({ title: 'Solo', occasion: 'solo', rating: 'family', packs: ['town', 'nature'], promptCount, timerMinutes: null, hostPlays: true, judging: 'ai_only', characterId: 'guide', destination: null, afterDark: false, explore: { center, radiusKm: 1.6, places } }) as GameSettings;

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
	it('swaps a place prompt for new wording at the same place', () => {
		const s = settings();
		const list = buildPromptList(s);
		const next = swapPrompt(s, list, list[0].id);
		expect(next[0].place?.name).toBe(list[0].place?.name);
		expect(next[0].text).not.toBe(list[0].text);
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
