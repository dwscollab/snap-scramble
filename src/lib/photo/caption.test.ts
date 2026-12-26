import { describe, expect, it } from 'vitest';
import { captionColors, captionFonts, noEdits } from './process';

describe('caption text', () => {
	it('starts centered near the bottom, upright, in white bold', () => {
		const e = noEdits('none');
		expect([e.textX, e.textY, e.textScale, e.textAngle, e.textFont, e.textColor]).toEqual([0.5, 0.85, 1, 0, 'bold', 'white']);
		expect(e.caption).toBe('');
	});
	it('offers fonts phones already have and readable colors', () => {
		expect(captionFonts.map((f) => f.id)).toEqual(['bold', 'marker', 'typewriter', 'script', 'classic']);
		for (const f of captionFonts) expect(f.css).toContain('{px}px');
		expect(captionColors.length).toBe(6);
	});
});
