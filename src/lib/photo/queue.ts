// Offline upload queue: a shot taken in a dead zone waits on the phone and
// uploads when signal returns (on the `online` event and when the app opens).
import type { SubmitPhotoInput } from '$lib/services/backend';
import { backend } from '$lib/services/backend';
import { kv } from './idb';

interface Queued {
	gameId: string;
	input: SubmitPhotoInput;
	queuedAt: number;
}

const db = kv<Queued>('snap-scramble-queue', 'uploads');
let listeners: ((n: number) => void)[] = [];
let flushing = false;

/** A failure worth trying again later: no signal, a request that timed out, or a server hiccup (5xx). */
export function looksOffline(err: unknown): boolean {
	if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
	if (err instanceof TypeError) return true; // fetch network failure
	const e = err as { name?: string; status?: number } | null;
	if (e?.name === 'AbortError' || e?.name === 'TimeoutError') return true;
	return typeof e?.status === 'number' && (e.status >= 500 || e.status === 408 || e.status === 429);
}

export async function enqueue(gameId: string, input: SubmitPhotoInput) {
	await db.set(`${gameId}:${Date.now()}`, { gameId, input, queuedAt: Date.now() });
	notify();
}

export async function pendingCount(gameId?: string): Promise<number> {
	const keys = await db.keys();
	return gameId ? keys.filter((k) => k.startsWith(gameId + ':')).length : keys.length;
}

async function notify() {
	const n = await pendingCount();
	listeners.forEach((l) => l(n));
}

export function onQueueChange(fn: (n: number) => void): () => void {
	listeners.push(fn);
	void pendingCount().then(fn);
	return () => (listeners = listeners.filter((l) => l !== fn));
}

let errorListeners: ((msg: string) => void)[] = [];
/** Hear about a photo the game refused (not a signal problem), so the player knows it didn't post. */
export function onQueueError(fn: (msg: string) => void): () => void {
	errorListeners.push(fn);
	return () => (errorListeners = errorListeners.filter((l) => l !== fn));
}

/**
 * Upload waiting photos one at a time, oldest first, until none are left. Only one
 * flush runs at once; photos added while it runs are picked up before it stops.
 */
export async function flush() {
	if (flushing) return;
	flushing = true;
	try {
		const be = await backend();
		for (;;) {
			const key = (await db.keys()).sort()[0];
			if (!key) break;
			const item = await db.get(key);
			if (!item) {
				await db.del(key);
				continue;
			}
			void notify();
			try {
				await be.submitPhoto(item.gameId, item.input);
				await db.del(key);
			} catch (e) {
				if (looksOffline(e)) break; // try again when signal is back
				await db.del(key); // a real refusal (game ended, etc.): drop it and say so
				const msg = e instanceof Error && e.message ? e.message : 'A photo didn\'t post.';
				errorListeners.forEach((l) => l(msg));
			}
		}
	} finally {
		flushing = false;
		void notify();
	}
}

if (typeof window !== 'undefined') {
	// Phones don't always say when signal comes back (iPhones often stay "online" in a dead zone),
	// so waiting photos also retry every 30 seconds and whenever the app comes back to the front.
	addEventListener('online', () => void flush());
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'visible') void flush();
	});
	setInterval(() => {
		void pendingCount().then((n) => (n ? flush() : undefined));
	}, 30_000);
}
