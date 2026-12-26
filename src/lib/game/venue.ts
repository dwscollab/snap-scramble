// Prompts set at the night's venue (night out and party games with a place picked
// at setup): the place's name, sign, walls, menu, staff, booths. Built-in wording,
// used when AI is off or busy, picked by the game's rating. Pure; unit tested.
import { tuning } from './config';
import { poss } from './solo';
import type { Difficulty, GamePrompt, GameSettings, PromptType, Rating } from './types';

type T = [text: (v: string) => string, type: PromptType, difficulty: Difficulty];

/** "the Rusty Anchor", but never "the The Rusty Anchor". */
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const the = (v: string) => (/^the\s/i.test(v) ? v : `the ${v}`);

const family: T[] = [
	[(v) => `Your crew under ${the(v)} sign`, 'group', 'easy'],
	[(v) => `The strangest thing on the walls at ${v}`, 'find_fast', 'medium'],
	[(v) => `The best seat in ${v}, claimed by your team`, 'group', 'easy'],
	[(v) => `Something you'd only find at ${v}`, 'creative', 'hard'],
	[(v) => `${cap(the(v))} logo somewhere unexpected`, 'find_fast', 'medium']
];
const adult21: T[] = [
	[(v) => `Your crew's most X-rated pose under ${the(v)} sign`, 'group', 'medium'],
	[(v) => `The dirtiest-sounding drink on ${the(v)} menu`, 'find_fast', 'medium'],
	[(v) => `The raunchiest thing on the walls at ${v}`, 'find_fast', 'medium'],
	[(v) => `A lap sit in the best booth at ${v}`, 'group', 'easy'],
	[(v) => `A lipstick kiss on a napkin or coaster from ${v}`, 'object', 'easy'],
	[(v) => `${cap(the(v))} bartender's filthiest drink idea, on a napkin`, 'creative', 'hard'],
	[(v) => `${cap(the(v))} bathroom door, with your best can't-hold-it face`, 'creative', 'easy']
];
const adult18: T[] = [
	[(v) => `Your sultriest pose under ${the(v)} sign`, 'group', 'medium'],
	[(v) => `The naughtiest-sounding thing on ${the(v)} menu`, 'find_fast', 'medium'],
	[(v) => `A kiss on the cheek in the best booth at ${v}`, 'group', 'easy'],
	[(v) => `Something at ${v} shaped a little too suggestively`, 'find_fast', 'medium'],
	[(v) => `Your bedroom eyes, framed by ${the(v)} neon`, 'creative', 'easy']
];
const bank = (r: Rating) => (r === '21plus' ? adult21 : r === '18plus' ? adult18 : family);

/** The venue's name as players would say it: no "(demo location)", at most 4 words. */
export function venueName(name: string): string {
	return name.replace(/\s*\((demo[^)]*)\)\s*$/i, '').trim().split(/\s+/).slice(0, 4).join(' ');
}

export function venueCount(settings: Pick<GameSettings, 'occasion' | 'destination' | 'promptCount'>): number {
	if ((settings.occasion !== 'night_out' && settings.occasion !== 'party') || !settings.destination) return 0;
	return Math.min(4, Math.max(2, Math.round(settings.promptCount * 0.3)));
}

export function venuePrompt(settings: Pick<GameSettings, 'occasion' | 'destination' | 'rating'>, i: number, variant = 0): GamePrompt {
	const list = bank(settings.rating);
	const [text, type, difficulty] = list[(i + variant) % list.length];
	return {
		id: `venue-${i}` + (variant ? `-v${variant}` : ''),
		text: text(venueName(settings.destination!.name)),
		rating: settings.rating,
		occasions: [settings.occasion],
		type,
		difficulty,
		source: 'library',
		pack: 'venue',
		place: settings.destination,
		points: tuning.points[difficulty]
	};
}

export function venuePrompts(settings: Pick<GameSettings, 'occasion' | 'destination' | 'rating' | 'promptCount'>): GamePrompt[] {
	return Array.from({ length: venueCount(settings) }, (_, i) => venuePrompt(settings, i));
}

export const isVenuePrompt = (p: GamePrompt) => p.pack === 'venue';

// --- Pride pack: LGBTQ+ spots nearby (found on Google at setup) ---------------
const prideSpotTemplates: [(n: string) => string, PromptType, Difficulty][] = [
	[(n) => `Your crew's grand entrance at ${n}, full runway energy`, 'group', 'medium'],
	[(n) => `${poss(n)} sign, with your crew serving looks under it`, 'group', 'easy'],
	[(n) => `The best-dressed person at ${n}, crowned with a napkin tiara`, 'group', 'hard'],
	[(n) => `Your crew's chosen-family portrait inside ${n}`, 'group', 'medium']
];
// Solo: the same spots, written to one person.
const prideSpotSolo: [(n: string) => string, PromptType, Difficulty][] = [
	[(n) => `Your grand solo entrance at ${n}, full runway energy`, 'creative', 'medium'],
	[(n) => `${poss(n)} sign, with you serving looks under it`, 'place', 'easy'],
	[(n) => `A selfie with the best-dressed person at ${n}`, 'group', 'hard'],
	[(n) => `Someone at ${n} teaching you their signature move`, 'group', 'medium']
];

export const isSpotPrompt = (p: GamePrompt) => p.pack === 'pride-spot';

/** One prompt per LGBTQ+ spot the host added (up to three), set at that place. */
export function spotPrompts(settings: Pick<GameSettings, 'spots' | 'rating' | 'occasion' | 'packs'>, variant = 0): GamePrompt[] {
	if (settings.rating !== '21plus' || !settings.packs.includes('pride21') || !settings.spots?.length) return [];
	return settings.spots.slice(0, 3).map((spot, i) => {
		const bank = settings.occasion === 'solo' ? prideSpotSolo : prideSpotTemplates;
		const [text, type, difficulty] = bank[(i + variant) % bank.length];
		return {
			id: `pride-spot-${i}` + (variant ? `-v${variant}` : ''),
			text: text(venueName(spot.name)),
			rating: '21plus',
			occasions: [settings.occasion],
			type,
			difficulty,
			involvesPeople: true,
			source: 'library',
			pack: 'pride-spot',
			place: { ...spot, radiusKm: spot.radiusKm || 0.3 },
			points: tuning.points[difficulty]
		};
	});
}
