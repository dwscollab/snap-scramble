import { describe, expect, it } from 'vitest';
import { looksOffline } from './queue';

describe('offline photo queue', () => {
	it('keeps a photo for later on no signal, timeouts and server hiccups', () => {
		expect(looksOffline(new TypeError('Load failed'))).toBe(true);
		expect(looksOffline(Object.assign(new Error('t'), { name: 'TimeoutError' }))).toBe(true);
		expect(looksOffline(Object.assign(new Error('x'), { status: 503 }))).toBe(true);
	});
	it('drops a photo the game refuses', () => {
		expect(looksOffline(Object.assign(new Error("The game isn't running"), { status: 400 }))).toBe(false);
		expect(looksOffline(new Error('Unknown prompt'))).toBe(false);
	});
});
