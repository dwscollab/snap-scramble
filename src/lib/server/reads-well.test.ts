import { describe, expect, it } from 'vitest';
import { readsWell } from './ai';

describe('AI prompts that read well', () => {
	const road = { occasion: 'road_trip' as const };
	it('drops the muddled ones Jesse saw', () => {
		expect(readsWell("A bartender-style toast with a roadside flower, with the nearest barista's knowing permission, typed caption", road, 0)).toBe(false);
		expect(readsWell("A hubcap reflecting a teammate's smirk, taken with their permission, typed caption as their alibi", road, 0)).toBe(false);
	});
	it('drops vague staged-object prompts but keeps people posing', () => {
		expect(readsWell('The dashboard, staged as the scene of a very suspicious crime', road, 0)).toBe(false);
		expect(readsWell("Your car's cup holder, styled as the most risque centerpiece in the world", road, 0)).toBe(false);
		expect(readsWell('Your crew posed as the cast of a steamy road movie, at a stop', road, 0)).toBe(true);
	});
	it('keeps clear ones and limits captions to two', () => {
		expect(readsWell('A billboard that sounds filthy out of context', road, 0)).toBe(true);
		expect(readsWell('Your crew at a diner, with your worst pickup line as the caption', road, 1)).toBe(true);
		expect(readsWell('Your crew at a diner, with your worst pickup line as the caption', road, 2)).toBe(false);
	});
	it('keeps drinking out of road trips and crews out of solo', () => {
		expect(readsWell('A beer can shaped like a rocket', road, 0)).toBe(false);
		expect(readsWell('Your crew on a bench', { occasion: 'solo' }, 0)).toBe(false);
	});
});

describe('two-person games', () => {
	it('drop crew prompts when the game is for two, by setting or by name', async () => {
		const { readsWell } = await import('./ai');
		expect(readsWell('Your crew as a band album cover', { occasion: 'night_out', players: 'two' }, 0)).toBe(false);
		expect(readsWell('Your crew as a band album cover', { occasion: 'night_out', title: 'date nite' }, 0)).toBe(false);
		expect(readsWell('Your date as a band album cover', { occasion: 'night_out', title: 'date nite' }, 0)).toBe(true);
		expect(readsWell('Your crew as a band album cover', { occasion: 'night_out', title: 'Mia birthday' }, 0)).toBe(true);
	});
	it('the library leaves out group prompts for two', async () => {
		const { eligiblePrompts } = await import('$lib/game/promptlist');
		const two = eligiblePrompts({ rating: 'family', packs: ['town', 'car', 'hockey'], destination: null, occasion: 'road_trip', title: 'Date nite drive' });
		expect(two.length).toBeGreaterThan(20);
		expect(two.filter((p) => /\b(crew|teammates?|your team)\b/i.test(p.text))).toEqual([]);
	});
});

describe('two players each take their own photo', () => {
	it('drops both-in-the-shot prompts that do not say how', async () => {
		const { readsWell } = await import('./ai');
		const two = { occasion: 'night_out' as const, players: 'two' as const };
		expect(readsWell('The two of you as a hockey card', two, 0)).toBe(false);
		expect(readsWell('The two of you as a hockey card, in a mirror selfie', two, 0)).toBe(true);
		expect(readsWell('Your date mid-laugh at the bar', two, 0)).toBe(true);
		expect(readsWell('Both of you kissing with the self-timer', two, 0)).toBe(true);
	});
});
