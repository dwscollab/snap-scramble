import { describe, expect, it, vi } from 'vitest';
vi.mock('$app/environment', () => ({ dev: true, browser: true }));
vi.mock('@vercel/analytics/sveltekit', () => ({ injectAnalytics: vi.fn(), track: vi.fn() }));
const { redactUrl, eventProps } = await import('./analytics');

describe('analytics privacy', () => {
	it('blanks game ids and join codes, and drops query strings and hash flags', () => {
		expect(redactUrl('https://snap-scramble.vercel.app/game/7f3a9c?x=1#AFTERDARK')).toBe('https://snap-scramble.vercel.app/game/[id]');
		expect(redactUrl('https://snap-scramble.vercel.app/game/7f3a9c/recap')).toBe('https://snap-scramble.vercel.app/game/[id]/recap');
		expect(redactUrl('https://snap-scramble.vercel.app/join/HAWK42')).toBe('https://snap-scramble.vercel.app/join/[code]');
		expect(redactUrl('https://snap-scramble.vercel.app/host/new#AFTERDARK')).toBe('https://snap-scramble.vercel.app/host/new');
		expect(redactUrl('https://snap-scramble.vercel.app/auth/callback?code=secret&next=/host/new')).toBe('https://snap-scramble.vercel.app/auth/callback');
	});
	it('sends only known occasion and rating values', () => {
		expect(eventProps({ occasion: 'night_out', rating: '21plus', name: 'Jo', prompt: 'x' } as never)).toEqual({ occasion: 'night_out', rating: '21plus' });
		expect(eventProps({ occasion: 'my house at 12 Elm St', rating: 'spicy' })).toEqual({});
		expect(eventProps(null)).toEqual({});
	});
});
