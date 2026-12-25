import { createServerClient } from '@supabase/ssr';
import { redirect, type Handle } from '@sveltejs/kit';
import { enabled, serverEnv } from '$lib/server/env';
import { finishEmailLink, linkParams } from '$lib/server/auth-link';
import { signInExpired } from '$lib/game/config';

export const handle: Handle = async ({ event, resolve }) => {
	if (enabled.supabase && serverEnv.supabaseAnonKey) {
		event.locals.supabase = createServerClient(serverEnv.supabaseUrl, serverEnv.supabaseAnonKey, {
			cookies: {
				getAll: () => event.cookies.getAll(),
				setAll: (cookies) => {
					for (const { name, value, options } of cookies) event.cookies.set(name, value, { ...options, path: '/' });
				}
			}
		});
	} else {
		event.locals.supabase = null;
	}

	let cached: Promise<import('@supabase/supabase-js').User | null> | null = null;
	// getUser() asks Supabase Auth to validate the session instead of trusting the cookie.
	event.locals.getUser = () =>
		(cached ??= event.locals.supabase
			? event.locals.supabase.auth.getUser().then(async ({ data, error }) => {
					if (error || !data.user) return null;
					// A month after signing in, hosts sign in again (the free plan has no session time limit).
					if (signInExpired(data.user)) {
						await event.locals.supabase!.auth.signOut({ scope: 'local' }).catch(() => {});
						return null;
					}
					return data.user;
				})
			: Promise.resolve(null));

	// Safety net: if Supabase sent the email link to the Site URL instead of
	// /auth/callback (for example when the Redirect URLs list doesn't include this
	// site), finish the sign-in here and drop the link's params from the address.
	const q = event.url.searchParams;
	if (event.locals.supabase && event.request.method === 'GET' && event.url.pathname !== '/auth/callback' && !event.url.pathname.startsWith('/api/') && (q.has('code') || q.has('token_hash'))) {
		const ok = await finishEmailLink(event.locals.supabase, q);
		const clean = new URL(event.url);
		for (const k of linkParams) clean.searchParams.delete(k);
		if (!ok) clean.searchParams.set('signin', 'failed');
		redirect(303, clean.pathname + clean.search); // a thrown redirect keeps the new session cookies
	}

	return resolve(event, {
		filterSerializedResponseHeaders: (name) => name === 'content-range' || name === 'x-supabase-api-version'
	});
};
