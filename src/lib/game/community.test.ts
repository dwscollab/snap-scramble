import { describe, expect, it } from 'vitest';
import { communityPrompts, looksLikeAName, shareCandidates } from './community';
import type { Game, GamePrompt, GameSnapshot, Photo } from './types';

const host = (id: string, text: string, rating: GamePrompt['rating'] = 'family'): GamePrompt =>
	({ id, text, rating, occasions: ['party'], type: 'creative', difficulty: 'medium', source: 'host', pack: 'custom', place: null, points: 20 }) as GamePrompt;
const lib = { id: 'lib1', text: 'A red door', rating: 'family', occasions: ['party'], type: 'find_fast', difficulty: 'easy', source: 'library', pack: 'town', place: null, points: 10 } as GamePrompt;
const pass = (promptId: string): Photo => ({ id: 'ph-' + promptId, promptId, playerId: 'a', status: 'pass' }) as Photo;

function snap(prompts: GamePrompt[], photos: Photo[]): GameSnapshot {
	return { game: { id: 'g', occasion: 'party', rating: 'family', prompts, status: 'ended' } as unknown as Game, players: [], photos, votes: [], favorites: [], lines: [] };
}

describe('shared library', () => {
	it('only shares host prompts a player completed that pass the checks', () => {
		const prompts = [host('h1', 'A sandwich built like a skyscraper'), host('h2', 'A photo with Grandma Rosa'), host('h3', 'Call me at 805 555 1212'), host('h4', 'Your best wine face'), host('h5', 'A sock puppet interview'), lib];
		const s = snap(prompts, [pass('h1'), pass('h2'), pass('h3'), pass('h4'), pass('lib1')]);
		expect(shareCandidates(s).map((p) => p.id)).toEqual(['h1']);
	});
	it('spots likely names', () => {
		expect(looksLikeAName('A photo with Grandma Rosa')).toBe(true);
		expect(looksLikeAName('Your best DJ pose')).toBe(false);
	});
	it('builds the library from reviewed prompts, once per wording, within the rating', () => {
		const games = [
			{ occasion: 'party' as const, rating: 'family' as const, prompts: [{ ...host('h1', 'A sandwich built like a skyscraper'), shareable: true }, { ...host('h2', 'Not reviewed') }] },
			{ occasion: 'night_out' as const, rating: '21plus' as const, prompts: [{ ...host('h3', 'A sandwich built like a  skyscraper'), shareable: true }, { ...host('h4', 'Your filthiest toast', '21plus'), shareable: true }] }
		];
		const all = communityPrompts(games);
		expect(all.map((p) => p.text)).toEqual(['A sandwich built like a skyscraper', 'Your filthiest toast']);
		expect(all.every((p) => p.pack === 'community')).toBe(true);
		expect(communityPrompts(games, 'family').map((p) => p.text)).toEqual(['A sandwich built like a skyscraper']);
	});
});
