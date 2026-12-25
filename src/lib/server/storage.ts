// Where photo files live. Cloudflare R2 when its four settings are in place;
// otherwise a private Supabase Storage bucket in the same Supabase project, so a
// game works before R2 is set up. Either way the phone encrypts each photo with
// the game's key before upload, so the store only ever holds scrambled bytes,
// and every link is short-lived.
import { error } from '@sveltejs/kit';
import { enabled, serverEnv } from './env';
import * as r2 from './r2';
import { supabaseAdmin } from './supabase';

export { safeKey } from './r2';

export const BUCKET = 'snap-photos';
const path = (gameId: string, key: string) => `games/${gameId}/${key}`;

export type StoreKind = 'r2' | 'supabase' | 'none';
export const storeKind = (): StoreKind => (enabled.r2 ? 'r2' : enabled.supabase ? 'supabase' : 'none');

/** What the phone needs to send one file: where to PUT it and any extra headers. */
export interface UploadTarget {
	url: string;
	headers: Record<string, string>;
}

let bucketReady: Promise<void> | null = null;
/** Make the private bucket on first use (a fresh project has none). */
function ensureBucket(): Promise<void> {
	bucketReady ??= (async () => {
		const db = supabaseAdmin();
		const { data } = await db.storage.getBucket(BUCKET);
		if (data) return;
		const { error: e } = await db.storage.createBucket(BUCKET, { public: false, fileSizeLimit: '15MB' });
		if (e && !/exist/i.test(e.message)) throw e;
	})().catch((e) => {
		bucketReady = null; // try again next time
		throw e;
	});
	return bucketReady;
}

function notSetUp(): never {
	error(503, "Photo storage isn't set up on this site yet, so photos can't be posted. The host can add it in the site's settings.");
}

/** Wrap a storage failure in a message people can act on instead of "Internal Error". */
async function friendly<T>(work: () => Promise<T>, what: string): Promise<T> {
	try {
		return await work();
	} catch (e) {
		if (e && typeof e === 'object' && 'status' in e) throw e; // already an HTTP error
		console.error(`photo storage: ${what} failed`, e);
		error(502, `The photo couldn't be ${what} just now. Check your signal and try again in a minute.`);
	}
}

export async function uploadTargets(gameId: string, keys: string[]): Promise<UploadTarget[]> {
	const kind = storeKind();
	if (kind === 'none') notSetUp();
	return friendly(async () => {
		if (kind === 'r2') {
			const urls = await Promise.all(keys.map((k) => r2.uploadUrl(gameId, k)));
			return urls.map((url) => ({ url, headers: {} }));
		}
		await ensureBucket();
		const db = supabaseAdmin();
		return Promise.all(
			keys.map(async (k) => {
				const { data, error: e } = await db.storage.from(BUCKET).createSignedUploadUrl(path(gameId, k));
				if (e || !data) throw e ?? new Error('no upload link');
				// The token in the link is what allows the write; the publishable key only gets it past the gateway.
				return { url: data.signedUrl, headers: { 'x-upsert': 'false', apikey: serverEnv.supabaseAnonKey } };
			})
		);
	}, 'uploaded');
}

export async function viewUrl(gameId: string, key: string): Promise<string> {
	const kind = storeKind();
	if (kind === 'none') notSetUp();
	return friendly(async () => {
		if (kind === 'r2') return r2.viewUrl(gameId, key);
		const { data, error: e } = await supabaseAdmin().storage.from(BUCKET).createSignedUrl(path(gameId, key), 600);
		if (e || !data) throw e ?? new Error('no view link');
		return data.signedUrl;
	}, 'loaded');
}

/** Delete specific photo files of a game (a photo the host removed). */
export async function deletePhotoFiles(gameId: string, keys: string[]): Promise<void> {
	const safe = keys.filter(r2.safeKey);
	if (!safe.length) return;
	const kind = storeKind();
	if (kind === 'r2') return r2.deletePhotoFiles(gameId, safe);
	if (kind === 'supabase') await supabaseAdmin().storage.from(BUCKET).remove(safe.map((k) => path(gameId, k)));
}

/** Delete every photo file of a game (yearly cleanup). Returns how many went. */
export async function deleteGamePhotos(gameId: string): Promise<number> {
	const kind = storeKind();
	if (kind === 'r2') return r2.deleteGamePhotos(gameId);
	if (kind !== 'supabase') return 0;
	const store = supabaseAdmin().storage.from(BUCKET);
	let deleted = 0;
	for (;;) {
		const { data } = await store.list(`games/${gameId}`, { limit: 100 });
		const names = (data ?? []).map((f) => `games/${gameId}/${f.name}`);
		if (!names.length) return deleted;
		const { error: e } = await store.remove(names);
		if (e) return deleted;
		deleted += names.length;
	}
}
