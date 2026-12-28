import { describe, expect, it, vi } from 'vitest';
vi.mock('./env', () => ({ serverEnv: { supabaseServiceKey: 'test-key' } }));
import { makeClaimToken, readClaimToken } from './claim';

const guest = '3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b';

describe('guest claim token', () => {
	it('reads back the guest account for a day', () => {
		const t = makeClaimToken(guest, 1000);
		expect(readClaimToken(t, 2000)).toBe(guest);
		expect(readClaimToken(t, 1000 + 25 * 3600_000)).toBeNull();
	});
	it('rejects a token that was changed', () => {
		const t = makeClaimToken(guest, 1000);
		const [body, sig] = t.split('.');
		const other = Buffer.from(JSON.stringify({ g: '00000000-0000-0000-0000-000000000000', exp: 9e15 })).toString('base64url');
		expect(readClaimToken(`${other}.${sig}`, 2000)).toBeNull();
		expect(readClaimToken(`${body}.x${sig.slice(1)}`, 2000)).toBeNull();
		expect(readClaimToken('nonsense', 2000)).toBeNull();
	});
});

describe('player token', async () => {
	const { makePlayerToken, readPlayerToken } = await import('./claim');
	it('names the same player in the same game, for good', () => {
		const t = makePlayerToken('game-1', 'player-9');
		expect(readPlayerToken(t, 'game-1')).toBe('player-9');
		expect(readPlayerToken(t, 'game-2')).toBeNull();
		expect(readPlayerToken(t.slice(0, -2) + 'xx', 'game-1')).toBeNull();
		expect(readPlayerToken('', 'game-1')).toBeNull();
	});
});
