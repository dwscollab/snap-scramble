import { describe, expect, it } from 'vitest';
import { vibeFrom } from './maps';

describe('place vibe from Google', () => {
	it('turns Google fields into plain kinds and traits', () => {
		const v = vibeFrom({ primaryTypeDisplayName: { text: 'Sports bar' }, types: ['sports_bar', 'bar', 'point_of_interest', 'establishment'], servesBeer: true, goodForWatchingSports: true, priceLevel: 'PRICE_LEVEL_INEXPENSIVE', editorialSummary: { text: 'Lively spot with wings and big screens. Trivia on Tuesdays.' } });
		expect(v.kinds).toEqual(['Sports bar', 'bar']);
		expect(v.tags).toEqual(['beer', 'sports on TV', 'cheap']);
		expect(v.summary).toBe('Lively spot with wings and big screens.');
	});
});
