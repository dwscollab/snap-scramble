import { redirect } from '@sveltejs/kit';
import { finishEmailLink, safeNext } from '$lib/server/auth-link';
import type { RequestHandler } from './$types';

// Where the sign-in email's link lands. Signs the host in, then back to where they started.
export const GET: RequestHandler = async ({ url, locals }) => {
	const next = safeNext(url.searchParams.get('next'));
	const ok = locals.supabase ? await finishEmailLink(locals.supabase, url.searchParams) : false;
	const back = new URL(next, url.origin);
	if (!ok) back.searchParams.set('signin', 'failed');
	redirect(303, back.pathname + back.search);
};
