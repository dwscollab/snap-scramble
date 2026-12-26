import { describe, expect, it } from 'vitest';
import { library, packs, packsFor } from './prompts';

const count = (id: string) => library.filter((p) => p.pack === id).length;
const alcohol = /\b(beer|wine|vodka|whiskey|tequila|drunk|booze|cocktails?|bars?|bartender|tipsy|sober|body shots?)\b/i;

describe('prompt library', () => {
	it('has a full family and teen library', () => {
		for (const id of ['town', 'nature', 'party', 'explorer']) expect(count(id), id).toBeGreaterThanOrEqual(35);
		for (const id of ['car', 'stops', 'holiday', 'dares', 'weekend']) expect(count(id), id).toBeGreaterThanOrEqual(23);
	});

	it('offers dare styles beyond mild ones, in their own group', () => {
		const dares = packs.filter((p) => p.group === 'dares').map((p) => p.id);
		expect(dares).toEqual(expect.arrayContaining(['dares', 'dares_bold', 'dares_social', 'dares_stunt', 'wild21', 'flirty']));
		expect(packsFor('teen', 'party', false).filter((p) => p.group === 'dares').length).toBeGreaterThanOrEqual(3);
		expect(packsFor('teen', 'party', false).some((p) => p.id === 'wild21')).toBe(false);
		expect(packsFor('21plus', 'night_out', true).some((p) => p.id === 'wild21')).toBe(true);
	});

	it('keeps every prompt short, and the wild packs follow the adult rules', () => {
		for (const p of library) expect(p.text.split(/\s+/).length, p.text).toBeLessThanOrEqual(15);
		for (const p of library.filter((x) => x.pack === 'wild21' || x.pack === 'flirty')) {
			expect(p.text.split(/\s+/).length, p.text).toBeLessThan(15);
			expect(p.text).not.toMatch(/with permission|stranger|chug|drink faster|another round|most drinks/i);
		}
		for (const p of library.filter((x) => x.pack === 'flirty' || x.pack === 'afterdark')) expect(p.text, p.text).not.toMatch(alcohol);
	});

	it('marks prompts that involve people so the app shows "Ask first"', () => {
		for (const p of library.filter((x) => /you just met|new friend/i.test(x.text))) expect(p.involvesPeople, p.text).toBe(true);
	});

	it('has a 21+ Pride pack, and LGBTQ+ spots become prompts at each spot', async () => {
		const { spotPrompts } = await import('$lib/game/venue');
		expect(count('pride21')).toBeGreaterThanOrEqual(25);
		expect(packsFor('21plus', 'night_out', true).some((p) => p.id === 'pride21')).toBe(true);
		expect(packsFor('18plus', 'night_out', true).some((p) => p.id === 'pride21')).toBe(false);
		for (const p of library.filter((x) => x.pack === 'pride21')) expect(p.text).not.toMatch(/with permission|stranger|chug|drink faster|most drinks/i);
		const spots = [{ name: 'The Glitter Room', lat: 1, lng: 1, radiusKm: 0.3 }];
		const out = spotPrompts({ spots, rating: '21plus', occasion: 'night_out', packs: ['pride21'] });
		expect(out).toHaveLength(1);
		expect(out[0].place?.name).toBe('The Glitter Room');
		expect(spotPrompts({ spots, rating: '21plus', occasion: 'night_out', packs: ['bar'] })).toHaveLength(0);
	});
});

describe('discreet bar dares and pose dares', async () => {
	const { eligiblePrompts } = await import('$lib/game/promptlist');
	const { poseById } = await import('./poses');
	const base = { rating: '21plus' as const, destination: null };
	it('keeps explicit poses out of bars and solo outings', () => {
		const bar = eligiblePrompts({ ...base, occasion: 'night_out', packs: ['poses21'] });
		const home = eligiblePrompts({ ...base, occasion: 'party', packs: ['poses21'] });
		const solo = eligiblePrompts({ ...base, occasion: 'solo', packs: ['poses21'] });
		expect(bar.some((p) => p.privateOnly)).toBe(false);
		expect(home.some((p) => p.privateOnly)).toBe(true);
		expect(solo.every((p) => !p.duo)).toBe(true);
		for (const p of home) expect(poseById(p.pose)).toBeTruthy();
	});
	it('night out packs ask for little writing and no taking clothes off', () => {
		const night = library.filter((p) => ['bar', 'wild21', 'afterdark', 'pride21', 'solo21', 'flirty'].includes(p.pack));
		expect(night.filter((p) => /shirtless|topless|strip|underwear|lingerie|\bbra\b/i.test(p.text))).toEqual([]);
		const writes = night.filter((p) => /\b(writ\w*|sketch\w*|draw|drawn)\b/i.test(p.text) && !/typed on/i.test(p.text));
		expect(writes.length).toBeLessThanOrEqual(5);
	});
});
