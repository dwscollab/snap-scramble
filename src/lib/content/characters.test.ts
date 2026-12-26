import { describe, expect, it } from 'vitest';
import { bankLine, characters, charactersFor, defaultCharacterFor } from './characters';
import type { HostEvent } from '$lib/game/types';

const events: HostEvent[] = ['game_start', 'prompt_drop', 'hint', 'nudge', 'photo_pass', 'photo_vote', 'photo_fail', 'time_warning', 'lead_change', 'recap'];
const alcohol = /\b(beer|wine|vodka|whiskey|tequila|drunk|booze|cocktails?|bars?|tipsy|sober)\b/i;
const swears = /\b(damn|hell|shit|fuck\w*|ass|bitch|crap)\b/i;

describe('host characters', () => {
	it('has nine hosts with unique ids and names', () => {
		expect(characters).toHaveLength(9);
		expect(new Set(characters.map((c) => c.id)).size).toBe(9);
		expect(new Set(characters.map((c) => c.name)).size).toBe(9);
	});

	it('gives every host an engine, examples and three backup lines per event', () => {
		for (const c of characters) {
			expect(c.engine.length).toBeGreaterThan(40);
			expect(c.examples.length).toBeGreaterThanOrEqual(5);
			for (const e of events) expect(c.lines[e].length, `${c.id} ${e}`).toBeGreaterThanOrEqual(3);
		}
	});

	it('keeps family and teen backup lines free of drinking and swearing', () => {
		for (const c of characters.filter((x) => x.tier === 'family' || x.tier === 'teen')) {
			const all = [...c.examples, ...Object.values(c.lines).flat()].join(' ');
			expect(all, c.id).not.toMatch(alcohol);
			expect(all, c.id).not.toMatch(swears);
		}
	});

	it('keeps the 18+ host off drinking, since players may be under 21', () => {
		const marlo = characters.find((c) => c.tier === '18plus')!;
		expect([...marlo.examples, ...Object.values(marlo.lines).flat()].join(' ')).not.toMatch(alcohol);
	});

	it('only uses hockey words for the announcer in its backup lines when none are tied to hockey', () => {
		const remy = characters.find((c) => c.id === 'announcer')!;
		expect(Object.values(remy.lines).flat().join(' ')).not.toMatch(/puck|rink|hockey|period/i);
	});

	it('picks a host by occasion, and the adult tiers get their own', () => {
		expect(defaultCharacterFor('family', 'road_trip')).toBe('dj');
		expect(defaultCharacterFor('family', 'party')).toBe('party');
		expect(defaultCharacterFor('teen', 'night_out')).toBe('announcer');
		expect(defaultCharacterFor('21plus', 'night_out')).toBe('bartender');
		expect(defaultCharacterFor('18plus', 'party')).toBe('latenight');
		expect(defaultCharacterFor('family', 'weekend')).toBe('dispatch');
		expect(defaultCharacterFor('family', 'solo')).toBe('guide');
		expect(charactersFor('family').map((c) => c.id)).toEqual(['ranger', 'robot', 'party', 'dj', 'dispatch', 'guide']);
	});

	it('fills backup lines without leaving blanks', () => {
		const line = bankLine('dj', 'lead_change', {}, () => 0);
		expect(line).not.toMatch(/\{|\}/);
		expect(line).toContain('everyone');
	});
});
