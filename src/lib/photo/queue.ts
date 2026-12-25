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

export function looksOffline(err: unknown): boolean {
	if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
	return err instanceof TypeError; // fetch network failure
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

export async function flush() {
	if (flushing) return;
	flushing = true;
	try {
		const be = await backend();
		for (const key of await db.keys()) {
			const item = await db.get(key);
			if (!item) continue;
			try {
				await be.submitPhoto(item.gameId, item.input);
				await db.del(key);
			} catch (e) {
				if (looksOffline(e)) break;
				await db.del(key); // a real rejection (game ended, etc.): drop it
			}
		}
	} finally {
		flushing = false;
		void notify();
	}
}

if (typeof window !== 'undefined') {
	addEventListener('online', () => void flush());
}
