// Photo pipeline in the browser: decode -> square crop -> player preset and quick
// edits (pixel math, so it matches on every browser, including older iOS Safari
// without canvas filters) -> ~1600 px WebP (JPEG where WebP encode isn't
// supported). Re-encoding through canvas drops EXIF, so stored files carry no GPS.
import type { PresetId } from '$lib/game/types';

export interface Look {
	brightness: number; // -1..1
	contrast: number; // -1..1
	saturation: number; // -1..1
	warmth: number; // -1..1
	fade: number; // 0..1 (lifts blacks)
	grayscale: boolean;
}

export const presets: { id: PresetId; label: string; look: Look }[] = [
	{ id: 'none', label: 'Natural', look: { brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0, grayscale: false } },
	{ id: 'warm', label: 'Warm', look: { brightness: 0.04, contrast: 0.06, saturation: 0.08, warmth: 0.35, fade: 0.05, grayscale: false } },
	{ id: 'faded', label: 'Faded', look: { brightness: 0.05, contrast: -0.18, saturation: -0.25, warmth: 0.12, fade: 0.22, grayscale: false } },
	{ id: 'bw', label: 'Black and white', look: { brightness: 0.02, contrast: 0.18, saturation: 0, warmth: 0, fade: 0.06, grayscale: true } },
	{ id: 'punchy', label: 'Punchy', look: { brightness: 0.02, contrast: 0.25, saturation: 0.35, warmth: 0.05, fade: 0, grayscale: false } }
];

export function presetLook(id: PresetId): Look {
	return (presets.find((p) => p.id === id) ?? presets[0]).look;
}

export interface Edits {
	preset: PresetId;
	brightness: number; // added on top of the preset, -0.5..0.5
	contrast: number; // added on top of the preset, -0.5..0.5
	zoom: number; // 1..3
	offsetX: number; // -1..1 within the free space
	offsetY: number;
}

export const noEdits = (preset: PresetId): Edits => ({ preset, brightness: 0, contrast: 0, zoom: 1, offsetX: 0, offsetY: 0 });

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Apply a look to RGBA pixels in place. Pure; unit tested. */
export function applyLook(data: Uint8ClampedArray, look: Look): void {
	const b = look.brightness * 255;
	const c = 1 + look.contrast;
	const sat = 1 + look.saturation;
	const warmR = look.warmth * 22;
	const warmB = -look.warmth * 22;
	const fadeLift = look.fade * 60;
	const fadeScale = 1 - look.fade * 0.25;
	for (let i = 0; i < data.length; i += 4) {
		let r = data[i];
		let g = data[i + 1];
		let bl = data[i + 2];
		const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
		if (look.grayscale) {
			r = g = bl = lum;
		} else if (sat !== 1) {
			r = lum + (r - lum) * sat;
			g = lum + (g - lum) * sat;
			bl = lum + (bl - lum) * sat;
		}
		r = (r - 128) * c + 128 + b + warmR;
		g = (g - 128) * c + 128 + b;
		bl = (bl - 128) * c + 128 + b + warmB;
		if (fadeLift) {
			r = r * fadeScale + fadeLift;
			g = g * fadeScale + fadeLift;
			bl = bl * fadeScale + fadeLift;
		}
		data[i] = clamp(r);
		data[i + 1] = clamp(g);
		data[i + 2] = clamp(bl);
	}
}

export function lookFor(edits: Edits): Look {
	const base = presetLook(edits.preset);
	return { ...base, brightness: base.brightness + edits.brightness, contrast: base.contrast + edits.contrast };
}

export type Decoded = ImageBitmap | HTMLImageElement;

export async function decodeImage(file: Blob): Promise<Decoded> {
	if (typeof createImageBitmap === 'function') {
		try {
			// 'from-image' honours EXIF orientation (phone photos are often rotated)
			return await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
		} catch {
			/* fall through to <img> decode, e.g. for formats createImageBitmap rejects */
		}
	}
	const url = URL.createObjectURL(file);
	try {
		const img = new Image();
		img.decoding = 'async';
		img.src = url;
		await img.decode();
		return img;
	} finally {
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
}

function dims(img: Decoded) {
	return 'naturalWidth' in img ? { w: img.naturalWidth, h: img.naturalHeight } : { w: img.width, h: img.height };
}

/** Draw a square crop of the image at `size` px with the edits applied. */
export function renderSquare(img: Decoded, edits: Edits, size: number, withLook = true): HTMLCanvasElement {
	const { w, h } = dims(img);
	const side = Math.min(w, h) / Math.max(1, edits.zoom);
	const freeX = w - side;
	const freeY = h - side;
	const sx = freeX / 2 + (edits.offsetX * freeX) / 2;
	const sy = freeY / 2 + (edits.offsetY * freeY) / 2;
	const canvas = document.createElement('canvas');
	const out = Math.round(Math.min(size, side) || size);
	canvas.width = canvas.height = out;
	const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
	if (withLook) {
		const look = lookFor(edits);
		const id = ctx.getImageData(0, 0, out, out);
		applyLook(id.data, look);
		ctx.putImageData(id, 0, 0);
	}
	return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement, quality = 0.82): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob(
			(webp) => {
				if (webp && webp.type === 'image/webp') return resolve(webp);
				// Older Safari can't encode WebP and silently returns PNG; use JPEG instead.
				canvas.toBlob((jpg) => (jpg ? resolve(jpg) : reject(new Error('Could not encode photo'))), 'image/jpeg', quality);
			},
			'image/webp',
			quality
		);
	});
}

/** Small JPEG for the AI judge (keeps cost and upload size down). Returns base64 without prefix. */
export function judgeImage(canvas: HTMLCanvasElement, size = 512): string {
	const c = document.createElement('canvas');
	c.width = c.height = size;
	c.getContext('2d')!.drawImage(canvas, 0, 0, size, size);
	return c.toDataURL('image/jpeg', 0.7).split(',')[1] ?? '';
}

export interface Processed {
	image: Blob;
	original: Blob;
	judge: string;
}

export async function processPhoto(img: Decoded, edits: Edits, size = 1600): Promise<Processed> {
	const filtered = renderSquare(img, edits, size, true);
	const plain = renderSquare(img, { ...edits, preset: 'none', brightness: 0, contrast: 0 }, size, false);
	const [image, original] = await Promise.all([canvasToBlob(filtered), canvasToBlob(plain)]);
	return { image, original, judge: judgeImage(filtered) };
}
