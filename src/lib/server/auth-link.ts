// Email-link sign-in (Supabase's default Magic Link email). The link comes back
// with ?code= (PKCE, the @supabase/ssr default) or ?token_hash=&type= (a custom
// template). Either way the server finishes the sign-in, sets the session
// cookies and sends the host back to the page they started from.
import type { EmailOtpType, SupabaseClient } from '@supabase/supabase-js';

/** Only same-site paths: never let a link send someone to another site. */
export function safeNext(next: string | null | undefined): string {
	if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
	return next;
}

const otpTypes: EmailOtpType[] = ['magiclink', 'email', 'signup', 'invite', 'recovery', 'email_change'];

/** Finish the sign-in from the link's query. Returns true when a session was set. */
export async function finishEmailLink(sb: SupabaseClient, params: URLSearchParams): Promise<boolean> {
	const code = params.get('code');
	if (code) {
		const { error } = await sb.auth.exchangeCodeForSession(code);
		return !error;
	}
	const tokenHash = params.get('token_hash');
	const type = params.get('type') as EmailOtpType | null;
	if (tokenHash && type && otpTypes.includes(type)) {
		const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type });
		return !error;
	}
	return false;
}

/** The link's own params, dropped from the address once used. */
export const linkParams = ['code', 'token_hash', 'type', 'next'];
