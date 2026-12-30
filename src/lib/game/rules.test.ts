import { describe, expect, it } from 'vitest';
import { characters, charactersFor } from '$lib/content/characters';
import { library, packs, packsFor } from '$lib/content/prompts';
import { ratingAllowed, tuning } from './config';
import { narrate } from './narrator';
import { buildPromptList, personalDetailIssue, swapPrompt } from './promptlist';
import { canFavorite, distanceKm, makeCode, placeCheck, resolvePhoto, scoreboard, voteQueue } from './rules';
import type { Game, GameSettings, GameSnapshot, Photo, Player } from './types';
import { applyLook, presetInfo, presetLook, presets } from '$lib/photo/process';

const settings: GameSettings = {
	title: 'Test',
	occasion: 'road_trip',
	rating: 'family',
	packs: ['car', 'hockey', 'stops'],
	promptCount: 12,
	timerMinutes: null,
	hostPlays: true,
	judging: 'ai_votes',
	characterId: 'ranger',
	destination: { name: 'Arena', lat: 37.33, lng: -121.9, radiusKm: 1.5 },
	afterDark: false
};

function seeded(seed = 1) {
	return () => {
		seed = (seed * 16807) % 2147483647;
		return (seed - 1) / 2147483646;
	};
}

function snap(over: Partial<Game> = {}): GameSnapshot {
	const prompts = buildPromptList(settings, seeded(3));
	const game: Game = { ...settings, id: 'g', code: 'ABCDE', hostId: 'u', status: 'live', prompts, createdAt: 0, startedAt: 0, endsAt: null, endedAt: null, ...over };
	const players: Player[] = ['host', 'a', 'b', 'c'].map((id, i) => ({ id, gameId: 'g', nickname: id, preset: 'none', isHost: i === 0, joinedAt: i }));
	return { game, players, photos: [], votes: [], favorites: [], lines: [] };
}

function photo(id: string, playerId: string, promptId: string, over: Partial<Photo> = {}): Photo {
	return { id, gameId: 'g', playerId, promptId, createdAt: Number(id.replace(/\D/g, '')) || 1, key: id + '.img', originalKey: id + '.orig', preset: 'none', location: null, placeName: null, placeCheck: null, judge: { verdict: 'pass', reason: '' }, challenged: false, hostRuling: null, status: 'judging', ...over };
}

describe('prompt library', () => {
	it('has unique ids and short prompts', () => {
		expect(new Set(library.map((p) => p.id)).size).toBe(library.length);
		for (const p of library) expect(p.text.split(/\s+/).length).toBeLessThanOrEqual(15);
	});
	it('keeps adult packs behind After Dark', () => {
		expect(packsFor('family', 'night_out', false).some((p) => p.afterDark)).toBe(false);
		expect(packsFor('21plus', 'night_out', true).map((p) => p.id)).toContain('bar');
		expect(packsFor('18plus', 'night_out', true).map((p) => p.id)).toContain('afterdark');
		expect(packsFor('family', 'road_trip', true).every((p) => p.rating === 'family')).toBe(true);
		expect(packs.filter((p) => p.afterDark).every((p) => p.rating === '21plus' || p.rating === '18plus')).toBe(true);
	});
	it('rates tiers separately', () => {
		expect(ratingAllowed('family', '18plus')).toBe(true);
		expect(ratingAllowed('teen', 'family')).toBe(false);
		expect(ratingAllowed('18plus', '21plus')).toBe(false);
		expect(ratingAllowed('21plus', 'teen')).toBe(false);
	});
	it('offers characters only within the rating', () => {
		expect(charactersFor('family').every((c) => c.tier === 'family')).toBe(true);
		expect(charactersFor('18plus').map((c) => c.id)).toContain('latenight');
		expect(charactersFor('teen').map((c) => c.id)).not.toContain('bartender');
		for (const c of characters) for (const lines of Object.values(c.lines)) expect(lines.length).toBeGreaterThanOrEqual(3);
	});
});

describe('prompt list builder', () => {
	it('builds the requested count, opens with two easy prompts, and ties arena prompts to the destination', () => {
		const list = buildPromptList(settings, seeded(7));
		expect(list).toHaveLength(12);
		expect(list[0].difficulty).toBe('easy');
		expect(list[1].difficulty).toBe('easy');
		for (const p of list.filter((p) => p.pack === 'hockey' && p.place)) expect(p.place?.name).toBe('Arena');
		expect(new Set(list.map((p) => p.id)).size).toBe(12);
	});
	it('drops destination prompts when there is no destination', () => {
		const list = buildPromptList({ ...settings, destination: null, promptCount: 16 }, seeded(2));
		expect(list.every((p) => p.place === null)).toBe(true);
	});
	it('never puts three of a type in a row', () => {
		const list = buildPromptList({ ...settings, promptCount: 16 }, seeded(11));
		for (let i = 4; i < list.length; i++) expect(list[i].type === list[i - 1].type && list[i].type === list[i - 2].type).toBe(false);
	});
	it('swaps without duplicating', () => {
		const list = buildPromptList(settings, seeded(5));
		const next = swapPrompt(settings, list, list[3].id, seeded(9));
		expect(next[3].id).not.toBe(list[3].id);
		expect(new Set(next.map((p) => p.id)).size).toBe(next.length);
	});
	it('flags personal details in host prompts', () => {
		expect(personalDetailIssue('call me at 555 123 4567')).not.toBeNull();
		expect(personalDetailIssue('email a@b.co')).not.toBeNull();
		expect(personalDetailIssue('A red mailbox')).toBeNull();
	});
});

describe('judging and votes', () => {
	it('passes AI passes and sends unsure to a vote', () => {
		const s = snap();
		const p = s.game.prompts[0].id;
		expect(resolvePhoto(photo('ph1', 'a', p), [], s.players, s.game)).toBe('pass');
		expect(resolvePhoto(photo('ph2', 'a', p, { judge: { verdict: 'unsure', reason: '' } }), [], s.players, s.game)).toBe('voting');
		expect(resolvePhoto(photo('ph3', 'a', p, { judge: null }), [], s.players, s.game)).toBe('judging');
	});
	it('majority wins and a tie goes to the player; nobody votes on their own photo', () => {
		const s = snap();
		const ph = photo('ph1', 'a', s.game.prompts[0].id, { judge: { verdict: 'unsure', reason: '' } });
		const others = ['host', 'b', 'c'];
		expect(resolvePhoto(ph, [{ photoId: 'ph1', playerId: 'host', approve: false }, { photoId: 'ph1', playerId: 'b', approve: false }], s.players, s.game)).toBe('fail');
		expect(resolvePhoto(ph, [{ photoId: 'ph1', playerId: 'host', approve: true }, { photoId: 'ph1', playerId: 'b', approve: true }], s.players, s.game)).toBe('pass');
		expect(resolvePhoto(ph, [{ photoId: 'ph1', playerId: 'a', approve: true }], s.players, s.game)).toBe('voting');
		const withPhoto = { ...s, photos: [{ ...ph, status: 'voting' as const }] };
		expect(voteQueue(withPhoto, 'a')).toHaveLength(0);
		for (const id of others) expect(voteQueue(withPhoto, id)).toHaveLength(1);
		// two players besides the owner: 1-1 is a tie -> pass
		const small = { ...s, players: s.players.filter((p) => p.id !== 'c') };
		expect(resolvePhoto(ph, [{ photoId: 'ph1', playerId: 'host', approve: true }, { photoId: 'ph1', playerId: 'b', approve: false }], small.players, small.game)).toBe('pass');
	});
	it('sends calls to a non-playing host', () => {
		const s = snap({ hostPlays: false });
		expect(resolvePhoto(photo('ph1', 'a', 'x', { judge: { verdict: 'fail', reason: '' } }), [], s.players, s.game)).toBe('host');
		expect(resolvePhoto(photo('ph1', 'a', 'x', { judge: { verdict: 'fail', reason: '' }, hostRuling: 'pass' }), [], s.players, s.game)).toBe('pass');
	});
	it('fails place prompts shot outside the area', () => {
		const place = { name: 'Arena', lat: 37.33, lng: -121.9, radiusKm: 1.5 };
		expect(placeCheck(place, { lat: 37.331, lng: -121.901, accuracy: 5, source: 'gps', at: 0 })).toBe('in');
		expect(placeCheck(place, { lat: 36.6, lng: -121.9, accuracy: 5, source: 'gps', at: 0 })).toBe('out');
		expect(placeCheck(place, null)).toBe('unknown');
		expect(placeCheck(null, null)).toBeNull();
		expect(distanceKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111.2, 0);
	});
});

describe('scoring', () => {
	it('adds base points, a first-to-complete bonus, and capped favorites', () => {
		const s = snap();
		const [p0, p1] = s.game.prompts;
		s.photos = [photo('ph1', 'a', p0.id, { status: 'pass' }), photo('ph2', 'b', p0.id, { status: 'pass' }), photo('ph3', 'b', p1.id, { status: 'pass' }), photo('ph4', 'c', p1.id, { status: 'fail' })];
		s.favorites = [{ playerId: 'c', photoId: 'ph1' }, { playerId: 'b', photoId: 'ph1' }, { playerId: 'host', photoId: 'ph1' }];
		const rows = scoreboard(s);
		const a = rows.find((r) => r.playerId === 'a')!;
		const b = rows.find((r) => r.playerId === 'b')!;
		expect(a.base).toBe(p0.points);
		expect(a.firstBonus).toBe(tuning.firstToCompleteBonus);
		expect(b.base).toBe(p0.points + p1.points);
		expect(b.firstBonus).toBe(tuning.firstToCompleteBonus);
		expect(a.favoriteVotes).toBe(3);
		expect(a.favoritePoints).toBeLessThan(3 * tuning.favoritePoints + 1);
		expect(rows.find((r) => r.playerId === 'c')!.total).toBe(0);
	});
	it('limits favorites and blocks your own photo', () => {
		const s = snap({ status: 'favorites' });
		s.photos = ['1', '2', '3', '4'].map((n) => photo('ph' + n, 'b', 'x', { status: 'pass' }));
		s.photos.push(photo('ph9', 'a', 'x', { status: 'pass' }));
		expect(canFavorite(s, 'a', 'ph9')).toBe(false);
		s.favorites = ['ph1', 'ph2', 'ph3'].map((photoId) => ({ playerId: 'a', photoId }));
		expect(canFavorite(s, 'a', 'ph4')).toBe(false);
		expect(canFavorite(s, 'a', 'ph1')).toBe(true); // toggle off
	});
});

describe('narration and codes', () => {
	it('announces the start and the first prompt', () => {
		const before = snap({ status: 'lobby' });
		const after = snap({ status: 'live' });
		const ev = narrate(before, after).map((e) => e.event);
		expect(ev).toEqual(['game_start', 'prompt_drop']);
	});
	it('makes codes without look-alike letters', () => {
		for (let i = 0; i < 200; i++) expect(makeCode()).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
	});
});

describe('photo looks', () => {
	it('turns pixels gray for black and white and leaves alpha alone', () => {
		const px = new Uint8ClampedArray([200, 40, 40, 255]);
		applyLook(px, presetLook('hard_bw'));
		expect(px[0]).toBe(px[1]);
		expect(px[1]).toBe(px[2]);
		expect(px[3]).toBe(255);
	});
	it('natural look changes nothing', () => {
		const px = new Uint8ClampedArray([10, 120, 250, 255]);
		applyLook(px, presetLook('none'));
		expect([...px]).toEqual([10, 120, 250, 255]);
	});
	it('offers 6 to 8 film looks with original names and descriptions', () => {
		const film = presets.filter((p) => p.id !== 'none');
		expect(film.length).toBeGreaterThanOrEqual(6);
		expect(film.length).toBeLessThanOrEqual(8);
		expect(new Set(presets.map((p) => p.label)).size).toBe(presets.length);
		for (const p of presets) {
			expect(p.description.length).toBeGreaterThan(10);
			expect(`${p.label} ${p.description}`).not.toMatch(/\b(fuji\w*|kodak|polaroid|ilford|agfa|portra|velvia|ektar|land camera|instax)\b/i);
		}
	});
	it('maps old preset ids to the nearest film look', () => {
		expect(presetInfo('warm').id).toBe('golden');
		expect(presetInfo('bw').id).toBe('instant_bw');
		expect(presetInfo('punchy').id).toBe('vivid');
		expect(presetInfo('nope').id).toBe('none');
	});
	it('darkens the corners for a vignette and repeats the same grain for the same seed', () => {
		const n = 9;
		const grey = () => new Uint8ClampedArray(n * n * 4).fill(160);
		const a = grey();
		const b = grey();
		applyLook(a, presetLook('instant'), n, n, 3);
		applyLook(b, presetLook('instant'), n, n, 3);
		expect([...a]).toEqual([...b]);
		const mid = (4 * n + 4) * 4;
		const corner = 0;
		const lum = (d: Uint8ClampedArray, i: number) => d[i] + d[i + 1] + d[i + 2];
		const plain = grey();
		applyLook(plain, { ...presetLook('instant'), grain: 0 }, n, n);
		expect(lum(plain, corner)).toBeLessThan(lum(plain, mid));
	});
});

describe('adult packs', () => {
	it('21+ and 18+ packs are full-size, real prompts that follow the drinking rule', async () => {
		const { library } = await import('$lib/content/prompts');
		const bar = library.filter((p) => p.pack === 'bar' || p.pack === 'houseparty');
		const dark = library.filter((p) => p.pack === 'afterdark');
		expect(bar.length).toBeGreaterThanOrEqual(30);
		expect(dark.length).toBeGreaterThanOrEqual(25);
		for (const p of [...bar, ...dark]) {
			expect(p.placeholder).toBeFalsy();
			expect(p.text.split(/\s+/).length).toBeLessThan(15);
			expect(p.text).not.toMatch(/chug|drink faster|another round|shots? for|most drinks/i);
			// no hedges in the wording; only players appear in photos
			expect(p.text).not.toMatch(/with permission|stranger/i);
			if (p.pack !== 'afterdark' && /someone (from|at|you)|bartender posing|another table|new friend|neighbor|you just met|best dancer/i.test(p.text)) expect(p.involvesPeople).toBe(true);
		}
		expect(bar.every((p) => p.rating === '21plus')).toBe(true);
		expect(dark.every((p) => p.rating === '18plus')).toBe(true);
	});
});


describe('blur test caption', async () => {
	const { isBlurTest, withBlurTest, blurReason } = await import('./rules');
	it('only the exact caption triggers it', () => {
		expect(isBlurTest('#blurtest')).toBe(true);
		expect(isBlurTest('  #BlurTest ')).toBe(true);
		expect(isBlurTest('blurtest')).toBe(false);
		expect(isBlurTest('my #blurtest photo')).toBe(false);
	});
	it("blurs the photo and keeps the AI's own call for the host", () => {
		const j = withBlurTest({ verdict: 'pass', reason: 'A red door' });
		expect(j).toMatchObject({ sensitive: true, sensitiveBy: 'test', aiSensitive: false });
		expect(blurReason({ judge: j } as never)).toBe("Blurred by the #blurtest caption. The AI judge's own call: no nudity.");
		expect(blurReason({ judge: { verdict: 'unsure', reason: '', sensitive: true, sensitiveBy: 'nudity' } } as never)).toBe('Blurred because the AI judge saw nudity.');
		expect(blurReason({ judge: { verdict: 'pass', reason: '' } } as never)).toBeNull();
	});
});

describe('host not playing', async () => {
	const { resolvePhoto, eligibleVoters } = await import('./rules');
	const players = [{ id: 'h', isHost: true }, { id: 'a', isHost: false }, { id: 'b', isHost: false }] as never[];
	const photo = (judge: unknown, extra = {}) => ({ id: 'x', playerId: 'a', judge, hostRuling: null, placeCheck: null, challenged: false, ...extra }) as never;
	it('only the host and the AI judge; players never vote', () => {
		for (const judging of ['ai_votes', 'votes', 'ai_only'] as const) {
			const g = { rating: 'family', hostPlays: false, judging } as never;
			expect(eligibleVoters(photo(null), players, g)).toEqual([]);
			expect(resolvePhoto(photo({ verdict: 'pass', reason: '' }), [], players, g)).toBe('pass');
			expect(resolvePhoto(photo({ verdict: 'unsure', reason: '' }), [], players, g)).toBe('host');
			expect(resolvePhoto(photo({ verdict: 'pass', reason: '' }, { hostRuling: 'fail' }), [], players, g)).toBe('fail');
		}
	});
	it('a playing host keeps group votes', () => {
		const g = { rating: 'family', hostPlays: true, judging: 'votes' } as never;
		expect(resolvePhoto(photo({ verdict: 'pass', reason: '' }), [], players, g)).toBe('voting');
	});
});
