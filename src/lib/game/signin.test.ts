import { describe, expect, it } from 'vitest';
import { signInExpired } from './config';

describe('host sign-in time limit', () => {
	it('signs hosts out 30 days after their last sign-in, never guests', () => {
		const now = Date.parse('2027-02-01T00:00:00Z');
		expect(signInExpired({ last_sign_in_at: '2027-01-15T00:00:00Z' }, now)).toBe(false);
		expect(signInExpired({ last_sign_in_at: '2026-12-25T00:00:00Z' }, now)).toBe(true);
		expect(signInExpired({ is_anonymous: true, last_sign_in_at: '2026-01-01T00:00:00Z' }, now)).toBe(false);
		expect(signInExpired(null, now)).toBe(false);
	});
});
