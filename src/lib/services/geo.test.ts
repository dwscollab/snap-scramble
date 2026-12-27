import { describe, expect, it } from 'vitest';
import { kmFromLine, nearTrip, tripBox } from './geo';

const losOsos = { lat: 35.311, lng: -120.832 };
const sanJose = { lat: 37.332, lng: -121.901 };

describe('stop search on a road trip', () => {
	it('keeps the Starbucks on the drive and drops one in another state', () => {
		const onTheWay = { name: 'Starbucks Gilroy', lat: 37.0, lng: -121.57 };
		const farAway = { name: 'Starbucks Greenway Crossing', lat: 33.64, lng: -111.97 };
		expect(nearTrip([farAway, onTheWay], [losOsos, sanJose], 100)).toEqual([onTheWay]);
		expect(kmFromLine(onTheWay, [losOsos, sanJose])).toBeLessThan(30);
	});
	it('biases searches to a box around the trip', () => {
		const [s, w, n, e] = tripBox([losOsos, sanJose])!;
		expect(s).toBeLessThan(35.311);
		expect(n).toBeGreaterThan(37.332);
		expect(w).toBeLessThan(-121.901);
		expect(e).toBeGreaterThan(-120.832);
	});
});
