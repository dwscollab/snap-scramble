import { error, json } from '@sveltejs/kit';
import { enabled, serverEnv } from '$lib/server/env';
import { deleteGamePhotos } from '$lib/server/storage';
import { supabaseAdmin } from '$lib/server/supabase';
import type { RequestHandler } from './$types';

// Daily Vercel cron: one cheap query keeps the free Supabase project awake, and
// games past their one-year mark are deleted with their photos and key.
// (The two-week download notice email comes with the gallery email, next stage.)
export const GET: RequestHandler = async ({ request }) => {
	if (serverEnv.cronSecret && request.headers.get('authorization') !== `Bearer ${serverEnv.cronSecret}`) error(401, 'Unauthorized');
	if (!enabled.supabase) return json({ ok: true, supabase: false });
	const db = supabaseAdmin();
	const { error: e } = await db.rpc('keepalive');
	let deleted = 0;
	const { data: old, error: e2 } = await db.from('games').select('id').lt('delete_after', new Date().toISOString()).limit(20);
	// a failed ping shows as a failed run in Vercel's cron log instead of a quiet 200
	if (e || e2) return json({ ok: false, error: (e ?? e2)?.message }, { status: 500 });
	for (const g of old ?? []) {
		await deleteGamePhotos(g.id).catch(() => 0);
		await db.from('games').delete().eq('id', g.id); // cascades to players, photos, votes and the key
		deleted++;
	}
	return json({ ok: true, deleted });
};
