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
