import { createServerClient } from '@supabase/ssr';
import type { Handle } from '@sveltejs/kit';
import { enabled, serverEnv } from '$lib/server/env';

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
			? event.locals.supabase.auth.getUser().then(({ data, error }) => (error ? null : data.user))
			: Promise.resolve(null));

	return resolve(event, {
		filterSerializedResponseHeaders: (name) => name === 'content-range' || name === 'x-supabase-api-version'
	});
};
