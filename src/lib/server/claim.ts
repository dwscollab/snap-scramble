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

// --- Player tokens -------------------------------------------------------------
// Given to a phone when it joins a game. If the phone's guest session is ever lost
// (a long sleep, a cleared session), the token puts that phone back in the game as
// the same player, with their photos and score. It names one player in one game.
const pkey = () => createHmac('sha256', serverEnv.supabaseServiceKey || 'dev-only').update('snap-scramble player token').digest();

export function makePlayerToken(gameId: string, playerId: string): string {
	const body = b64(JSON.stringify({ g: gameId, p: playerId }));
	return `${body}.${createHmac('sha256', pkey()).update(body).digest('base64url')}`;
}

/** The player a valid token names in this game, or null. */
export function readPlayerToken(token: string, gameId: string): string | null {
	const [body, sig] = (token ?? '').split('.');
	if (!body || !sig) return null;
	const want = createHmac('sha256', pkey()).update(body).digest();
	const got = Buffer.from(sig, 'base64url');
	if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
	try {
		const { g, p } = JSON.parse(Buffer.from(body, 'base64url').toString()) as { g?: string; p?: string };
		return g === gameId && typeof p === 'string' && p ? p : null;
	} catch {
		return null;
	}
}

// --- Team lead links -------------------------------------------------------------
// The team lead's share link carries this, so it joins someone straight onto the team.
// It names the lead too, so a link stops working if someone else becomes the lead.
const tkey = () => createHmac('sha256', serverEnv.supabaseServiceKey || 'dev-only').update('snap-scramble team invite').digest();
export function makeTeamInvite(gameId: string, teamId: string, leadId: string): string {
	return createHmac('sha256', tkey()).update(`${gameId}:${teamId}:${leadId}`).digest('base64url').slice(0, 22);
}
export function teamInviteOk(invite: string | undefined, gameId: string, teamId: string, leadId: string): boolean {
	if (!invite) return false;
	const want = Buffer.from(makeTeamInvite(gameId, teamId, leadId));
	const got = Buffer.from(invite);
	return got.length === want.length && timingSafeEqual(got, want);
}
