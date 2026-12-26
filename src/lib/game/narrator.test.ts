import { describe, expect, it } from 'vitest';
import { hostContext, isHockeyGame, narrate } from './narrator';
import type { Game, GameSnapshot, Photo } from './types';

function snap(over: Partial<Game> = {}): GameSnapshot {
	const game: Game = {
		title: 'Friday night', occasion: 'night_out', rating: '21plus', packs: ['bar'], promptCount: 8, timerMinutes: 60, hostPlays: true,
		judging: 'ai_votes', characterId: 'bartender', destination: { name: 'The Anchor', lat: 0, lng: 0, radiusKm: 1 }, afterDark: true,
		id: 'g', code: 'ABCDE', hostId: 'u', status: 'live', createdAt: 0, startedAt: 0, endsAt: 10 * 60000, endedAt: null,
		prompts: [{ id: 'p1', text: 'A dirty joke told with only a banana', points: 20 } as Game['prompts'][number]],
		...over
	};
	const players = ['king', 'pip'].map((id, i) => ({ id, gameId: 'g', nickname: id === 'king' ? 'King' : 'Pip', preset: 'none' as const, isHost: i === 0, joinedAt: i }));
	return { game, players, photos: [], votes: [], favorites: [], lines: [] };
}
const passed = (id: string, playerId: string): Photo =>
	({ id, gameId: 'g', playerId, promptId: 'p1', createdAt: 1, key: '', originalKey: '', preset: 'none', location: null, placeName: null, placeCheck: null, judge: { verdict: 'pass', reason: 'a banana held like a microphone' }, challenged: false, hostRuling: null, status: 'pass' }) as Photo;

describe('host context', () => {
	it('tells the host the occasion, venue, time left and its recent lines', () => {
		const s = snap();
		s.lines = ['one', 'two', 'three', 'four'].map((t, i) => ({ id: 'l' + i, at: i, event: 'photo_pass', text: t }));
		const ctx = hostContext(s, 0);
		expect(ctx.occasion).toBe('Night out');
		expect(ctx.venue).toBe('The Anchor');
		expect(ctx.minutesLeft).toBe(10);
		expect(ctx.recent).toBe('two | three | four');
	});
	it('spots hockey games from the pack, title or place', () => {
		expect(isHockeyGame(snap())).toBe(false);
		expect(isHockeyGame(snap({ packs: ['hockey'] }))).toBe(true);
		expect(isHockeyGame(snap({ title: 'Sharks game road trip', destination: { name: 'SAP Center ice rink', lat: 0, lng: 0, radiusKm: 1 } }))).toBe(true);
	});
	it('says the new lead once instead of a pass and a lead line for the same player', () => {
		const before = snap();
		const after = snap();
		after.photos = [passed('ph1', 'pip')];
		const ev = narrate(before, after);
		expect(ev.map((e) => e.event)).toEqual(['lead_change']);
		expect(ev[0].vars.leader).toBe('Pip');
		expect(ev[0].vars.venue).toBe('The Anchor');
	});
	it('gives the recap the podium, the favorite photo and a ride-home flag', () => {
		const before = snap();
		const after = snap({ status: 'ended' });
		after.photos = [passed('ph1', 'king')];
		after.favorites = [{ playerId: 'pip', photoId: 'ph1' }];
		const [recap] = narrate(before, after);
		expect(recap.event).toBe('recap');
		expect(String(recap.vars.podium)).toContain('King');
		expect(recap.vars.favorite).toBe('A dirty joke told with only a banana by King');
		expect(recap.vars.rideHome).toBe('yes');
	});
});
