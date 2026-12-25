import { beforeEach, describe, expect, it, vi } from 'vitest';

const flags = { r2: false, supabase: true };
vi.mock('./env', () => ({ enabled: flags, serverEnv: { supabaseAnonKey: 'sb_publishable_test', r2: {} } }));

const calls: string[] = [];
const bucket = {
	createSignedUploadUrl: vi.fn(async (p: string) => ({ data: { signedUrl: `https://x.supabase.co/storage/v1/object/upload/sign/snap-photos/${p}?token=t`, token: 't', path: p }, error: null })),
	createSignedUrl: vi.fn(async (p: string) => ({ data: { signedUrl: `https://x.supabase.co/storage/v1/object/sign/snap-photos/${p}?token=v` }, error: null })),
	remove: vi.fn(async (paths: string[]) => (calls.push(...paths), { data: [], error: null })),
	list: vi.fn(async () => ({ data: [], error: null }))
};
const storage = {
	getBucket: vi.fn(async () => ({ data: null, error: { message: 'Bucket not found' } })),
	createBucket: vi.fn(async () => ({ data: { name: 'snap-photos' }, error: null })),
	from: vi.fn(() => bucket)
};
vi.mock('./supabase', () => ({ supabaseAdmin: () => ({ storage }) }));
vi.mock('./r2', () => ({ safeKey: (k: string) => /^[A-Za-z0-9_-]{6,80}\.(img|orig)$/.test(k), uploadUrl: vi.fn(async () => 'https://r2/put'), viewUrl: vi.fn(async () => 'https://r2/get'), deletePhotoFiles: vi.fn(), deleteGamePhotos: vi.fn(async () => 0) }));

const s = await import('./storage');

describe('photo storage', () => {
	beforeEach(() => {
		flags.r2 = false;
		flags.supabase = true;
	});
	it('falls back to a private Supabase bucket when R2 is not set up', async () => {
		expect(s.storeKind()).toBe('supabase');
		const t = await s.uploadTargets('g1', ['abcdef123.img', 'abcdef123.orig']);
		expect(storage.createBucket).toHaveBeenCalledWith('snap-photos', expect.objectContaining({ public: false }));
		expect(t[0].url).toContain('/games/g1/abcdef123.img');
		expect(t[0].headers.apikey).toBe('sb_publishable_test');
		expect(await s.viewUrl('g1', 'abcdef123.img')).toContain('object/sign/snap-photos/games/g1/abcdef123.img');
		await s.deletePhotoFiles('g1', ['abcdef123.img', '../evil']);
		expect(calls).toEqual(['games/g1/abcdef123.img']);
	});
	it('uses R2 when it is configured', async () => {
		flags.r2 = true;
		expect(s.storeKind()).toBe('r2');
		expect((await s.uploadTargets('g1', ['abcdef123.img']))[0]).toEqual({ url: 'https://r2/put', headers: {} });
	});
	it('gives a clear message, not "Internal Error", when nothing is set up', async () => {
		flags.supabase = false;
		await expect(s.uploadTargets('g1', ['abcdef123.img'])).rejects.toMatchObject({ status: 503, body: { message: expect.stringContaining("isn't set up") } });
	});
	it('turns a storage failure into a message people can act on', async () => {
		bucket.createSignedUploadUrl.mockResolvedValueOnce({ data: null, error: { message: 'boom' } } as never);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await expect(s.uploadTargets('g1', ['abcdef123.img'])).rejects.toMatchObject({ status: 502 });
	});
});
