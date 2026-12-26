// Mystery spots: the prompt drops a pin on the map and keeps the place's name
// hidden until the photo is in. The player gets to the pin and takes a selfie
// with something or someone there. Pure; unit tested.
import { tuning } from './config';
import type { Difficulty, GamePrompt } from './types';

const soloTexts = [
	'Mystery spot: get to the pin and take a selfie with something or someone there',
	'Mystery spot: a selfie at the pin with the best thing you find there',
	'Mystery spot: find the pin, then a selfie with whatever makes it worth the trip'
];
const routeTexts = [
	'Mystery stop: at a stop by the pin, a selfie with something or someone there',
	'Mystery stop: at a stop by the pin, a selfie with the strangest thing there'
];

export const isMystery = (p: Pick<GamePrompt, 'mystery'>) => p.mystery === true;

/** What to call a prompt's place: "Mystery spot" until it's found. */
export function placeLabel(p: Pick<GamePrompt, 'mystery' | 'place' | 'alongKm'>, found = false): string {
	if (isMystery(p) && !found) return typeof p.alongKm === 'number' ? 'Mystery stop' : 'Mystery spot';
	return p.place?.name ?? '';
}

/** Turn a place prompt into a mystery spot: same place and id family, a pin instead of a name. */
export function asMystery(p: GamePrompt, i = 0): GamePrompt {
	const route = typeof p.alongKm === 'number';
	const bank = route ? routeTexts : soloTexts;
	const difficulty: Difficulty = p.difficulty === 'easy' ? 'medium' : p.difficulty;
	return {
		...p,
		id: `${p.id}-m`,
		text: bank[i % bank.length],
		type: 'place',
		difficulty,
		points: tuning.points[difficulty],
		involvesPeople: true,
		passengersOnly: route ? false : p.passengersOnly,
		mystery: true
	};
}

/** How many mystery spots a list of place prompts gets. */
export const mysteryCount = (places: number) => (places >= 7 ? 2 : places >= 3 ? 1 : 0);
