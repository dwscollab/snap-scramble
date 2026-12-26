// WCAG 2.2 AA contrast for every theme's color pairs, read from app.css.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../app.css', import.meta.url), 'utf8');

function block(selector: string): Record<string, string> {
	const i = css.indexOf(selector + ' {');
	if (i < 0) throw new Error('No block ' + selector);
	const body = css.slice(i, css.indexOf('}', i));
	const out: Record<string, string> = {};
	for (const m of body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2];
	return out;
}
const base = block(':root');
const themes: Record<string, Record<string, string>> = {
	paper: base,
	afterdark: { ...base, ...block(":root[data-afterdark='on']") }
};

type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const lum = (c: RGB) => {
	const [r, g, b] = c.map((v) => {
		const s = v / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const ratio = (a: RGB, b: RGB) => {
	const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
};

describe.each(Object.entries(themes))('%s theme', (_name, t) => {
	const c = (k: string) => hex(t[k]);
	const white = [255, 255, 255] as RGB;
	const text: [string, RGB, RGB][] = [
		['ink on ground', c('ink'), c('bg')],
		['muted on ground', c('muted'), c('bg')],
		['ink on notice, banner and tabs', c('ink'), c('bg2')],
		['muted on banner and demo strip', c('muted'), c('bg2')],
		['card muted on notice in a card', c('card-muted'), c('bg2')],
		['card text', c('card-ink'), c('card')],
		['card muted', c('card-muted'), c('card')],
		['field text', c('card-ink'), c('field-bg')],
		['placeholder', c('card-muted'), c('field-bg')],
		['accent button', c('accent-ink'), c('accent')],
		['disabled button', c('off-ink'), c('off-bg')],
		['danger button', white, c('danger')],
		['print caption', c('paper-ink'), c('paper')],
		['print stamp', c('paper-muted'), c('paper')],
		['print name', hex('#7a2e22'), c('paper')]
	];
	it.each(text)('%s meets 4.5:1', (_l, fg, bg) => expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5));
	const ui: [string, RGB, RGB][] = [
		['field and chip borders on card', c('field-line'), c('card')],
		['disabled outline', c('off-line'), c('off-bg')],
		['accent on ground (selected tab, pins)', c('accent'), c('bg')],
		['field borders on ground', c('field-line'), c('bg')]
	];
	it.each(ui)('%s meets 3:1', (_l, fg, bg) => expect(ratio(fg, bg)).toBeGreaterThanOrEqual(3));
});
