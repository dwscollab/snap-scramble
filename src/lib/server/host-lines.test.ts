import { describe, expect, it } from 'vitest';
import { cleanLine, failsRatingCheck } from './ai';

describe('host line checks', () => {
	it('blocks drinking, sex and swearing in family and teen games', () => {
		expect(failsRatingCheck('Damn, nice shot!', 'family')).toBe(true);
		expect(failsRatingCheck('Straight from the bar to first place', 'teen')).toBe(true);
		expect(failsRatingCheck('What a pass, Pip!', 'family')).toBe(false);
	});
	it('allows mild swearing at 21+ but never pushes drinking', () => {
		expect(failsRatingCheck('Damn. On the house.', '21plus')).toBe(false);
		expect(failsRatingCheck('Chug it and shoot again', '21plus')).toBe(true);
	});
	it('keeps drinking out of 18+ lines', () => {
		expect(failsRatingCheck('Holy hell, points!', '18plus')).toBe(false);
		expect(failsRatingCheck('Nobody here is sober enough for TV', '18plus')).toBe(true);
	});
	it('strips quotes and joins a single line, keeps up to six recap lines', () => {
		expect(cleanLine('"From downtown!"\nWhat a shot.')).toBe('From downtown! What a shot.');
		expect(cleanLine('- one\n- two\n\nthree', true)).toBe('one\ntwo\nthree');
		expect(cleanLine('1\n2\n3\n4\n5\n6\n7\n8', true).split('\n')).toHaveLength(6);
	});
});
