import { describe, expect, it } from 'vitest';
import { applyCrew } from './crew';
import { eligibleVoters, resolvePhoto, scoreboard } from './rules';
import type { Game, GameSnapshot, Player } from './types';

const players = [
	{ id: 'h', isHost: true, joinedAt: 1, nickname: 'Host' },
	{ id: 'a', isHost: false, joinedAt: 2, nickname: 'Ann' },
	{ id: 'b', isHost: false, joinedAt: 3, nickname: 'Bo' },
	{ id: 'c', isHost: false, joinedAt: 4, nickname: 'Cy' }
] as Player[];
let n = 0;
const id = () => `t${++n}`;
const base = { allowTeams: true, status: 'live', crew: undefined } as Pick<Game, 'crew' | 'allowTeams' | 'status'>;

describe('teams', () => {
	it('a team lead approves who joins; the lead link joins straight away', () => {
		let crew = applyCrew(base, players, { playerId: 'a', isHost: false }, { action: 'team_create', name: 'Road Hogs' }, { newId: id });
		const t = crew.teams[0];
		expect(t.leadId).toBe('a');
		crew = applyCrew({ ...base, crew }, players, { playerId: 'b', isHost: false }, { action: 'team_request', teamId: t.id });
		expect(crew.members.b).toEqual({ pending: t.id });
		expect(() => applyCrew({ ...base, crew }, players, { playerId: 'c', isHost: false }, { action: 'team_decide', playerId: 'b', approve: true })).toThrow();
		crew = applyCrew({ ...base, crew }, players, { playerId: 'a', isHost: false }, { action: 'team_decide', playerId: 'b', approve: true });
		expect(crew.members.b.team).toBe(t.id);
		crew = applyCrew({ ...base, crew }, players, { playerId: 'c', isHost: false }, { action: 'team_request', teamId: t.id }, { inviteOk: true });
		expect(crew.members.c.team).toBe(t.id);
		// the lead leaves: the next member leads
		crew = applyCrew({ ...base, crew }, players, { playerId: 'a', isHost: false }, { action: 'team_leave' });
		expect(crew.teams[0].leadId).toBe('b');
	});
	it('a team scores once per prompt, and teammates do not judge each other', () => {
		let crew = applyCrew(base, players, { playerId: 'a', isHost: false }, { action: 'team_create', name: 'Hogs' }, { newId: id });
		crew = applyCrew({ ...base, crew }, players, { playerId: 'b', isHost: false }, { action: 'team_request', teamId: crew.teams[0].id }, { inviteOk: true });
		const game = { ...base, crew, hostPlays: true, judging: 'ai_votes', prompts: [{ id: 'p1', points: 10 }] } as unknown as Game;
		const photo = (pid: string, player: string, at: number) => ({ id: pid, playerId: player, promptId: 'p1', createdAt: at, status: 'pass' });
		const s = { game, players, photos: [photo('x', 'a', 1), photo('y', 'b', 2), photo('z', 'c', 3)], votes: [], favorites: [], lines: [] } as unknown as GameSnapshot;
		const board = scoreboard(s);
		expect(board.find((r) => r.nickname === 'Hogs')).toMatchObject({ base: 10, firstBonus: 5, members: ['a', 'b'] });
		expect(board.find((r) => r.nickname === 'Cy')).toMatchObject({ base: 10, firstBonus: 0 });
		expect(eligibleVoters({ playerId: 'a' } as never, players, game).map((p) => p.id)).toEqual(['h', 'c']);
	});
});

describe('judges and removed players', () => {
	it('named judges vote instead of everyone, and the host can change them', () => {
		let crew = applyCrew({ ...base, allowTeams: false }, players, { playerId: 'h', isHost: true }, { action: 'judge', playerId: 'c', on: true });
		const game = { ...base, crew, hostPlays: false, judging: 'ai_votes' } as unknown as Game;
		const unsure = { id: 'x', playerId: 'a', judge: { verdict: 'unsure', reason: '' }, hostRuling: null, placeCheck: null, challenged: false } as never;
		expect(eligibleVoters(unsure, players, game).map((p) => p.id)).toEqual(['c']);
		expect(resolvePhoto(unsure, [], players, game)).toBe('voting');
		expect(resolvePhoto(unsure, [{ photoId: 'x', playerId: 'c', approve: true }], players, game)).toBe('pass');
		crew = applyCrew({ ...base, crew }, players, { playerId: 'h', isHost: true }, { action: 'judge', playerId: 'c', on: false });
		expect(resolvePhoto(unsure, [], players, { ...game, crew })).toBe('host');
		expect(() => applyCrew(base, players, { playerId: 'a', isHost: false }, { action: 'judge', playerId: 'c', on: true })).toThrow();
	});
	it('a removed player leaves their team, stops judging and drops off the scores', () => {
		let crew = applyCrew(base, players, { playerId: 'a', isHost: false }, { action: 'team_create', name: 'Solo' }, { newId: id });
		crew = applyCrew({ ...base, crew }, players, { playerId: 'h', isHost: true }, { action: 'boot', playerId: 'a' });
		expect(crew.teams).toEqual([]);
		expect(crew.members.a.bootedAt).toBeTruthy();
		const s = { game: { ...base, crew, hostPlays: false, prompts: [] }, players, photos: [], votes: [], favorites: [], lines: [] } as unknown as GameSnapshot;
		expect(scoreboard(s).map((r) => r.playerId)).toEqual(['b', 'c'].sort((x, y) => x.localeCompare(y)).map((x) => x));
		expect(() => applyCrew({ ...base, crew }, players, { playerId: 'a', isHost: false }, { action: 'team_create', name: 'Back' })).toThrow();
	});
});
