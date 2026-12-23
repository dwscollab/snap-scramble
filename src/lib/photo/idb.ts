// Tiny IndexedDB key/value store with an in-memory fallback (private browsing,
// sandboxed frames). Used by the mock photo store and the offline upload queue.

const memory = new Map<string, Map<string, unknown>>();

function open(db: string, store: string): Promise<IDBDatabase | null> {
	return new Promise((resolve) => {
		try {
			if (typeof indexedDB === 'undefined') return resolve(null);
			const req = indexedDB.open(db, 1);
			req.onupgradeneeded = () => req.result.createObjectStore(store);
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => resolve(null);
			req.onblocked = () => resolve(null);
		} catch {
			resolve(null);
		}
	});
}

export function kv<T>(db: string, store = 'kv') {
	let handle: Promise<IDBDatabase | null> | null = null;
	const get = () => (handle ??= open(db, store));
	const mem = () => {
		let m = memory.get(db + '/' + store);
		if (!m) memory.set(db + '/' + store, (m = new Map()));
		return m;
	};
	function run<R>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<R>): Promise<R | undefined> {
		return get().then(
			(d) =>
				new Promise<R | undefined>((resolve) => {
					if (!d) return resolve(undefined);
					try {
						const req = fn(d.transaction(store, mode).objectStore(store));
						req.onsuccess = () => resolve(req.result);
						req.onerror = () => resolve(undefined);
					} catch {
						resolve(undefined);
					}
				})
		);
	}
	return {
		async get(key: string): Promise<T | undefined> {
			const d = await get();
			if (!d) return mem().get(key) as T | undefined;
			return (await run<T>('readonly', (s) => s.get(key) as IDBRequest<T>)) ?? (mem().get(key) as T | undefined);
		},
		async set(key: string, value: T): Promise<void> {
			const d = await get();
			if (!d) {
				mem().set(key, value);
				return;
			}
			const ok = await run('readwrite', (s) => s.put(value, key));
			if (ok === undefined) mem().set(key, value);
		},
		async del(key: string): Promise<void> {
			mem().delete(key);
			await run('readwrite', (s) => s.delete(key));
		},
		async keys(): Promise<string[]> {
			const d = await get();
			const fromMem = [...mem().keys()];
			if (!d) return fromMem;
			const k = ((await run('readonly', (s) => s.getAllKeys())) ?? []) as IDBValidKey[];
			return [...new Set([...k.map(String), ...fromMem])];
		}
	};
}
