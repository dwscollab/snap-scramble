// Photo pipeline in the browser: decode -> square crop -> player preset and quick
// edits (pixel math, so it matches on every browser, including older iOS Safari
// without canvas filters) -> ~1600 px WebP (JPEG where WebP encode isn't
// supported). Re-encoding through canvas drops EXIF, so stored files carry no GPS.
import type { PresetId } from '$lib/game/types';

export type RGB = [number, number, number];

export interface Look {
	brightness: number; // -1..1
	contrast: number; // -1..1
	saturation: number; // -1..1
	warmth: number; // -1..1 (amber vs blue)
	tint: number; // -1..1 (green vs magenta)
	fade: number; // 0..1 (lifts blacks, like aged prints)
	/** Color added to shadows and to highlights (split toning), in 0..255 steps. */
	shadows: RGB;
	highlights: RGB;
	grayscale: boolean;
	/** Channel weights for black and white (like a colored lens filter). */
	bwMix: RGB;
	grain: number; // 0..1
	vignette: number; // 0..1
}

const base: Look = {
	brightness: 0,
	contrast: 0,
	saturation: 0,
	warmth: 0,
	tint: 0,
	fade: 0,
	shadows: [0, 0, 0],
	highlights: [0, 0, 0],
	grayscale: false,
	bwMix: [0.299, 0.587, 0.114],
	grain: 0,
	vignette: 0
};

/**
 * Classic film looks, graded in pixel math. Names are original and describe the
 * feel; they are inspired by kinds of film, not tied to any film brand.
 */
export const presets: { id: PresetId; label: string; description: string; look: Look }[] = [
	{ id: 'none', label: 'Natural', description: 'No film look, colors as shot', look: base },
	{
		id: 'golden',
		label: 'Golden Hour 200',
		description: 'Warm, golden everyday color film with soft yellow highlights',
		look: { ...base, brightness: 0.03, contrast: 0.08, saturation: 0.12, warmth: 0.38, fade: 0.06, shadows: [10, 4, -6], highlights: [10, 6, -10], grain: 0.18, vignette: 0.12 }
	},
	{
		id: 'evergreen',
		label: 'Evergreen 400',
		description: 'Cool everyday color film with green-leaning shadows and crisp skies',
		look: { ...base, contrast: 0.1, saturation: 0.05, warmth: -0.12, tint: -0.22, fade: 0.05, shadows: [-8, 8, 6], highlights: [0, 4, 6], grain: 0.24, vignette: 0.1 }
	},
	{
		id: 'vivid',
		label: 'Vivid Slide',
		description: 'Punchy, saturated slide film with deep blacks and bold color',
		look: { ...base, brightness: -0.02, contrast: 0.3, saturation: 0.48, warmth: 0.04, tint: 0.06, shadows: [-4, -2, 6], grain: 0.1, vignette: 0.22 }
	},
	{
		id: 'portrait',
		label: 'Soft Portrait',
		description: 'Gentle, low-contrast color film with warm, natural skin tones',
		look: { ...base, brightness: 0.05, contrast: -0.16, saturation: -0.12, warmth: 0.14, fade: 0.1, shadows: [6, 2, 0], highlights: [6, 4, 2], grain: 0.14, vignette: 0.06 }
	},
	{
		id: 'instant',
		label: 'Instant Color',
		description: 'Classic instant print: faded, creamy highlights, teal shadows and dark corners',
		look: { ...base, brightness: 0.04, contrast: -0.12, saturation: -0.18, warmth: 0.1, fade: 0.24, shadows: [-10, 6, 14], highlights: [14, 8, -6], grain: 0.22, vignette: 0.38 }
	},
	{
		id: 'instant_bw',
		label: 'Vintage Instant B&W',
		description: 'Old-school instant black and white with a faint warm tone, soft blacks and dark corners',
		look: { ...base, contrast: 0.08, grayscale: true, bwMix: [0.34, 0.5, 0.16], fade: 0.14, shadows: [4, 2, -2], highlights: [8, 5, 0], grain: 0.3, vignette: 0.42 }
	},
	{
		id: 'hard_bw',
		label: 'Hard Contrast B&W',
		description: 'Gritty, high-contrast black and white with heavy grain',
		look: { ...base, brightness: -0.02, contrast: 0.42, grayscale: true, bwMix: [0.45, 0.45, 0.1], grain: 0.45, vignette: 0.16 }
	}
];

/** Older preset ids from the first prototype map to the closest film look. */
const legacy: Record<string, PresetId> = { warm: 'golden', faded: 'portrait', bw: 'instant_bw', punchy: 'vivid' };

export function presetInfo(id: PresetId | string) {
	const real = (legacy[id] ?? id) as PresetId;
	return presets.find((p) => p.id === real) ?? presets[0];
}

export function presetLook(id: PresetId | string): Look {
	return presetInfo(id).look;
}

export interface Edits {
	preset: PresetId;
	brightness: number; // added on top of the preset, -0.5..0.5
	contrast: number; // added on top of the preset, -0.5..0.5
	zoom: number; // 1..3
	offsetX: number; // -1..1 within the free space
	offsetY: number;
	/** Typed text printed on the photo. */
	caption?: string;
	/** Where the text's center sits, 0..1 across and down the print. */
	textX?: number;
	textY?: number;
	/** Size multiplier (0.4..3) and turn in degrees. */
	textScale?: number;
	textAngle?: number;
	textFont?: CaptionFontId;
	textColor?: CaptionColorId;
}

export type CaptionFontId = 'bold' | 'marker' | 'typewriter' | 'script' | 'classic';
export type CaptionColorId = 'white' | 'black' | 'yellow' | 'pink' | 'cyan' | 'red';
/** Fonts that phones already have, so nothing is downloaded. */
export const captionFonts: { id: CaptionFontId; label: string; css: string }[] = [
	{ id: 'bold', label: 'Bold', css: '700 {px}px "Helvetica Neue", Helvetica, Arial, sans-serif' },
	{ id: 'marker', label: 'Marker', css: '700 {px}px "Marker Felt", "Chalkboard SE", "Comic Sans MS", "Comic Neue", cursive' },
	{ id: 'typewriter', label: 'Typewriter', css: '700 {px}px "American Typewriter", "Courier New", Courier, monospace' },
	{ id: 'script', label: 'Script', css: '400 {px}px "Snell Roundhand", "Segoe Script", "Brush Script MT", "Dancing Script", cursive' },
	{ id: 'classic', label: 'Classic', css: 'italic 700 {px}px Georgia, "Times New Roman", serif' }
];
export const captionColors: { id: CaptionColorId; label: string; fill: string; edge: string }[] = [
	{ id: 'white', label: 'White', fill: '#ffffff', edge: 'rgba(0,0,0,0.75)' },
	{ id: 'black', label: 'Black', fill: '#111111', edge: 'rgba(255,255,255,0.85)' },
	{ id: 'yellow', label: 'Yellow', fill: '#ffd60a', edge: 'rgba(0,0,0,0.75)' },
	{ id: 'pink', label: 'Pink', fill: '#ff5fa2', edge: 'rgba(0,0,0,0.7)' },
	{ id: 'cyan', label: 'Blue', fill: '#3dd9ff', edge: 'rgba(0,0,0,0.7)' },
	{ id: 'red', label: 'Red', fill: '#ff3b30', edge: 'rgba(255,255,255,0.8)' }
];
export const textDefaults = { textX: 0.5, textY: 0.85, textScale: 1, textAngle: 0, textFont: 'bold' as CaptionFontId, textColor: 'white' as CaptionColorId };

export const noEdits = (preset: PresetId): Edits => ({ preset, brightness: 0, contrast: 0, zoom: 1, offsetX: 0, offsetY: 0, caption: '', ...textDefaults });

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Small, fast integer hash for film grain (repeatable for the same seed). */
function hash(x: number, y: number, seed: number): number {
	let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Apply a look to RGBA pixels in place. Pure; unit tested. Width and height are
 * needed for the vignette and grain; grain is the same for the same seed.
 */
export function applyLook(data: Uint8ClampedArray, look: Look, width = 0, height = 0, seed = 7): void {
	const b = look.brightness * 255;
	const c = 1 + look.contrast;
	const sat = 1 + look.saturation;
	const warmR = look.warmth * 22;
	const warmB = -look.warmth * 22;
	const tintG = -look.tint * 16;
	const fadeLift = look.fade * 60;
	const fadeScale = 1 - look.fade * 0.25;
	const [sr, sg, sb] = look.shadows;
	const [hr, hg, hb] = look.highlights;
	const split = sr || sg || sb || hr || hg || hb;
	const [mr, mg, mb] = look.bwMix;
	const grain = look.grain * 38;
	const vig = width && height ? look.vignette : 0;
	const cx = width / 2;
	const cy = height / 2;
	const maxD2 = cx * cx + cy * cy || 1;
	for (let i = 0, p = 0; i < data.length; i += 4, p++) {
		let r = data[i];
		let g = data[i + 1];
		let bl = data[i + 2];
		const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
		if (look.grayscale) {
			r = g = bl = r * mr + g * mg + bl * mb;
		} else if (sat !== 1) {
			r = lum + (r - lum) * sat;
			g = lum + (g - lum) * sat;
			bl = lum + (bl - lum) * sat;
		}
		r = (r - 128) * c + 128 + b + warmR;
		g = (g - 128) * c + 128 + b + tintG;
		bl = (bl - 128) * c + 128 + b + warmB;
		if (split) {
			const t = (0.299 * r + 0.587 * g + 0.114 * bl) / 255;
			const sh = t < 0 ? 1 : t > 1 ? 0 : (1 - t) * (1 - t);
			const hi = t < 0 ? 0 : t > 1 ? 1 : t * t;
			r += sr * sh + hr * hi;
			g += sg * sh + hg * hi;
			bl += sb * sh + hb * hi;
		}
		if (fadeLift) {
			r = r * fadeScale + fadeLift;
			g = g * fadeScale + fadeLift;
			bl = bl * fadeScale + fadeLift;
		}
		if (vig || grain) {
			const x = width ? p % width : 0;
			const y = width ? (p / width) | 0 : 0;
			if (vig) {
				const dx = x - cx;
				const dy = y - cy;
				const f = 1 - vig * 0.75 * ((dx * dx + dy * dy) / maxD2) ** 1.4;
				r *= f;
				g *= f;
				bl *= f;
			}
			if (grain) {
				const n = (hash(x, y, seed) - 0.5) * grain;
				r += n;
				g += n;
				bl += n;
			}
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

export function dims(img: Decoded) {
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
		// grain is drawn per pixel; scale its seed spacing so small previews match the full print
		applyLook(id.data, look, out, out);
		ctx.putImageData(id, 0, 0);
	}
	if (edits.caption?.trim()) drawCaption(ctx, out, edits);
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

/** Print the typed text on the photo where the player placed it: their font, color, size and turn. */
export function drawCaption(ctx: CanvasRenderingContext2D, size: number, edits: Edits) {
	const words = (edits.caption ?? '').replace(/\s+/g, ' ').trim().slice(0, 90).split(' ');
	if (!words[0]) return;
	const font = captionFonts.find((f) => f.id === edits.textFont) ?? captionFonts[0];
	const color = captionColors.find((c) => c.id === edits.textColor) ?? captionColors[0];
	const px = size * 0.07 * Math.max(0.4, Math.min(3, edits.textScale ?? 1));
	ctx.save();
	ctx.font = font.css.replace('{px}', px.toFixed(1));
	// wrap to about 85% of the print's width at this size, three lines at most
	const maxW = size * 0.85;
	const lines: string[] = [];
	let line = '';
	for (const w of words) {
		const next = line ? `${line} ${w}` : w;
		if (ctx.measureText(next).width <= maxW || !line) line = next;
		else {
			lines.push(line);
			line = w;
		}
	}
	lines.push(line);
	const shown = lines.slice(0, 3);
	const lineH = px * 1.15;
	ctx.translate((edits.textX ?? 0.5) * size, (edits.textY ?? 0.85) * size);
	ctx.rotate(((edits.textAngle ?? 0) * Math.PI) / 180);
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.lineJoin = 'round';
	ctx.lineWidth = Math.max(2, px * 0.16);
	ctx.strokeStyle = color.edge;
	ctx.fillStyle = color.fill;
	shown.forEach((l, k) => {
		const y = (k - (shown.length - 1) / 2) * lineH;
		ctx.strokeText(l, 0, y);
		ctx.fillText(l, 0, y);
	});
	ctx.restore();
}

export async function processPhoto(img: Decoded, edits: Edits, size = 1600): Promise<Processed> {
	const filtered = renderSquare(img, edits, size, true);
	const plain = renderSquare(img, { ...edits, preset: 'none', brightness: 0, contrast: 0 }, size, false);
	const [image, original] = await Promise.all([canvasToBlob(filtered), canvasToBlob(plain)]);
	return { image, original, judge: judgeImage(filtered) };
}
