// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sharePhotos } from './share';

const jpeg = () => new Response(new Blob(['x'], { type: 'image/jpeg' }));

afterEach(() => vi.unstubAllGlobals());

describe('sharing photos', () => {
	it('opens the share sheet with the photos attached when the phone supports it', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => jpeg()));
		const share = vi.fn(async () => undefined);
		vi.stubGlobal('navigator', { share, canShare: () => true });
		const out = await sharePhotos([{ url: 'https://x/a', caption: 'A road sign' }, { url: 'https://x/b' }]);
		expect(out).toBe('shared');
		const arg = (share.mock.calls[0] as unknown as [{ files: File[] }])[0];
		expect(arg.files).toHaveLength(2);
		expect(arg.files[0].name).toBe('snap-scramble-1-a-road-sign.jpg');
	});
	it("downloads instead where files can't be shared", async () => {
		vi.stubGlobal('fetch', vi.fn(async () => jpeg()));
		vi.stubGlobal('navigator', {});
		URL.createObjectURL = vi.fn(() => 'blob:x');
		URL.revokeObjectURL = vi.fn();
		expect(await sharePhotos([{ url: 'https://x/a' }])).toBe('downloaded');
	});
	it("says so when a photo can't be fetched", async () => {
		vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 403 })));
		expect(await sharePhotos([{ url: 'https://x/a' }])).toBe('failed');
	});
});
