// Solo explorer: one prompt per real place near you. Pure; unit tested.
import { ratingAllowed, tuning } from './config';
import { spreadPick } from './route';
import type { Difficulty, GamePrompt, GameSettings, PromptType, Rating, SoloPlace } from './types';

const name = (n: string) => n.replace(/\s*\(demo[^)]*\)/i, '').trim();

const templates: { text: (n: string) => string; type: PromptType }[] = [
	{ text: (n) => `${n}, with you in the frame`, type: 'place' },
	{ text: (n) => `The sign or entrance at ${n}`, type: 'place' },
	{ text: (n) => `The most interesting detail at ${n}`, type: 'creative' },
	{ text: (n) => `${n}, framed like a postcard`, type: 'creative' },
	{ text: (n) => `Something at ${n} that is older than you`, type: 'object' }
];

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export const soloPromptId = (p: SoloPlace) => `solo-${hash(p.placeId ?? p.name).toString(36)}`;
export const isSoloPrompt = (p: GamePrompt) => p.pack === 'solo';

/** Farther places are harder. */
function difficultyFor(km: number): Difficulty {
	return km < 0.8 ? 'easy' : km < 2.4 ? 'medium' : 'hard';
}

/** How close a photo must be to count: parks and gardens are bigger. */
export function placeRadiusKm(kind?: string): number {
	return /park|garden|zoo|campus|beach|trail/i.test(kind ?? '') ? tuning.solo.parkRadiusKm : tuning.solo.placeRadiusKm;
}

export function soloPrompt(place: SoloPlace, rating: Rating, variant = 0, text?: string): GamePrompt {
	const t = templates[(hash(place.name) + variant) % templates.length];
	const difficulty = difficultyFor(place.km);
	return {
		id: soloPromptId(place) + (variant ? `-v${variant}` : ''),
		text: text ?? t.text(name(place.name)),
		rating: ratingAllowed('family', rating) ? 'family' : rating,
		occasions: ['solo'],
		type: t.type,
		difficulty,
		source: text ? 'ai' : 'library',
		pack: 'solo',
		place: { name: place.name, lat: place.lat, lng: place.lng, radiusKm: placeRadiusKm(place.kind), placeId: place.placeId, kind: place.kind },
		fact: place.fact ?? null,
		points: tuning.points[difficulty]
	};
}

/** One prompt per place, spread from near to far, up to the game's prompt count. */
export function soloPrompts(settings: Pick<GameSettings, 'occasion' | 'explore' | 'promptCount' | 'rating'>): GamePrompt[] {
	if (settings.occasion !== 'solo' || !settings.explore?.places.length) return [];
	const byDistance = [...settings.explore.places].sort((a, b) => a.km - b.km);
	return spreadPick(byDistance, settings.promptCount).map((p) => soloPrompt(p, settings.rating));
}

/** Straight-line distance in km. */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
	const r = Math.PI / 180;
	const dLat = (b.lat - a.lat) * r;
	const dLng = (b.lng - a.lng) * r;
	const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
	return 12742 * Math.asin(Math.sqrt(h));
}

/** Demo places around a point, for the phone-only demo. Their facts say they're placeholders. */
export function demoPlaces(center: { lat: number; lng: number }, radiusKm: number): SoloPlace[] {
	const names: [string, string][] = [
		['Old Mill', 'Historical landmark'],
		['Riverside Park', 'Park'],
		['Town Library', 'Library'],
		['Clock Tower', 'Tourist attraction'],
		['Corner Mural', 'Art gallery'],
		['History Museum', 'Museum'],
		['Train Depot', 'Historical landmark'],
		['Rose Garden', 'Park'],
		['Market Hall', 'Tourist attraction'],
		['Hilltop Lookout', 'Tourist attraction']
	];
	return names.map(([n, kind], i) => {
		const angle = (i / names.length) * 2 * Math.PI;
		const km = radiusKm * (0.15 + 0.08 * i);
		const lat = center.lat + (km / 111) * Math.cos(angle);
		const lng = center.lng + (km / (111 * Math.cos((center.lat * Math.PI) / 180))) * Math.sin(angle);
		return { name: `${n} (demo)`, lat, lng, kind, km, fact: { text: 'In a real game, a short fact about this place from Google or Wikipedia shows here.', source: 'Demo' } };
	});
}
