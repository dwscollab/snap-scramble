// Guests play with an anonymous account. To keep their games, they sign in with
// email; this token proves which guest account they came from. It's signed with a
// server-only key, lasts a day, and only moves games from the last 30 days.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { serverEnv } from './env';

const key = () => createHmac('sha256', serverEnv.supabaseServiceKey || 'dev-only').update('snap-scramble claim token').digest();
const b64 = (s: string) => Buffer.from(s).toString('base64url');

export function makeClaimToken(guestId: string, now = Date.now()): string {
	const body = b64(JSON.stringify({ g: guestId, exp: now + 24 * 3600_000 }));
	return `${body}.${createHmac('sha256', key()).update(body).digest('base64url')}`;
}

/** The guest account id in a valid, unexpired token, or null. */
export function readClaimToken(token: string, now = Date.now()): string | null {
	const [body, sig] = (token ?? '').split('.');
	if (!body || !sig) return null;
	const want = createHmac('sha256', key()).update(body).digest();
	const got = Buffer.from(sig, 'base64url');
	if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
	try {
		const { g, exp } = JSON.parse(Buffer.from(body, 'base64url').toString()) as { g?: string; exp?: number };
		if (!g || !exp || exp < now || !/^[0-9a-f-]{36}$/i.test(g)) return null;
		return g;
	} catch {
		return null;
	}
}

export const CLAIM_DAYS = 30;
