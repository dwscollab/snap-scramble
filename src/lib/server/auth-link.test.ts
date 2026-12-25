import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { finishEmailLink, safeNext } from './auth-link';

describe('email link sign-in', () => {
	it('only returns to pages on this site', () => {
		expect(safeNext('/host/new')).toBe('/host/new');
		expect(safeNext('/join/ABCDE?x=1')).toBe('/join/ABCDE?x=1');
		expect(safeNext('https://evil.example')).toBe('/');
		expect(safeNext('//evil.example')).toBe('/');
		expect(safeNext('/\\evil.example')).toBe('/');
		expect(safeNext(null)).toBe('/');
	});
	it('finishes a default (code) link and a custom-template (token hash) link', async () => {
		const exchangeCodeForSession = vi.fn().mockResolvedValue({ error: null });
		const verifyOtp = vi.fn().mockResolvedValue({ error: null });
		const sb = { auth: { exchangeCodeForSession, verifyOtp } } as unknown as SupabaseClient;
		expect(await finishEmailLink(sb, new URLSearchParams('code=abc'))).toBe(true);
		expect(exchangeCodeForSession).toHaveBeenCalledWith('abc');
		expect(await finishEmailLink(sb, new URLSearchParams('token_hash=th&type=magiclink'))).toBe(true);
		expect(verifyOtp).toHaveBeenCalledWith({ token_hash: 'th', type: 'magiclink' });
		expect(await finishEmailLink(sb, new URLSearchParams('token_hash=th&type=bogus'))).toBe(false);
		expect(await finishEmailLink(sb, new URLSearchParams(''))).toBe(false);
	});
	it('reports a failed link', async () => {
		const sb = { auth: { exchangeCodeForSession: vi.fn().mockResolvedValue({ error: new Error('expired') }) } } as unknown as SupabaseClient;
		expect(await finishEmailLink(sb, new URLSearchParams('code=old'))).toBe(false);
	});
});
