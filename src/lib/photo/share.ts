// Share photos through the phone's own share sheet (Instagram, X, Messages are a tap
// away there), with the image attached. Where a browser can't share files, the
// photos download instead. Nothing is posted anywhere by the app itself.

export interface ShareItem {
	url: string;
	/** Used for the file name and the share text. */
	caption?: string;
}

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled' | 'failed';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'photo';

/** A JPEG copy of a stored photo (stored prints can be WebP, which some apps won't take). */
async function asJpeg(item: ShareItem, n: number): Promise<File> {
	const res = await fetch(item.url, { mode: 'cors' });
	if (!res.ok) throw new Error(`photo ${res.status}`);
	let blob = await res.blob();
	if (blob.type !== 'image/jpeg' && typeof createImageBitmap === 'function') {
		const bmp = await createImageBitmap(blob);
		const c = document.createElement('canvas');
		c.width = bmp.width;
		c.height = bmp.height;
		c.getContext('2d')!.drawImage(bmp, 0, 0);
		blob = await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('encode'))), 'image/jpeg', 0.92));
	}
	return new File([blob], `snap-scramble-${n}-${slug(item.caption ?? '')}.jpg`, { type: 'image/jpeg' });
}

export async function sharePhotos(items: ShareItem[], text = 'From our Snap Scramble photo hunt'): Promise<ShareOutcome> {
	if (!items.length) return 'failed';
	let files: File[];
	try {
		files = await Promise.all(items.map((it, i) => asJpeg(it, i + 1)));
	} catch {
		return 'failed';
	}
	const nav = typeof navigator !== 'undefined' ? navigator : null;
	if (nav?.share && nav.canShare?.({ files })) {
		try {
			await nav.share({ files, text: items.length === 1 && items[0].caption ? `${items[0].caption} · Snap Scramble` : text });
			return 'shared';
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
			// fall through to a download
		}
	}
	for (const f of files) {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(f);
		a.download = f.name;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 4000);
	}
	return 'downloaded';
}
