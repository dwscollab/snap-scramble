// Library-first prompt list builder. AI (server) only fills gaps; this runs
// everywhere so a game can always start, even offline or with AI down.
import { library } from '$lib/content/prompts';
import { ratingAllowed, tuning } from './config';
import { isRoutePrompt, routePrompts, templatePrompt } from './route';
import { soloPrompts, swapSoloPrompt } from './solo';
import { isVenuePrompt, spotPrompts, venuePrompt, venuePrompts } from './venue';
import type { Difficulty, GamePrompt, GameSettings, Prompt, PromptType } from './types';

function shuffle<T>(arr: T[], rand: () => number): T[] {
	const a = [...arr];
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}

/** Prompts written for a group ("your crew", "a teammate") don't fit someone exploring alone. */
const GROUP_WORDS = /\b(crew|crews|team|teams|teammates?|your group|everyone in)\b/i;
export const fitsSolo = (p: Pick<Prompt, 'text' | 'duo'>) => !GROUP_WORDS.test(p.text) && !p.duo;
/** Two people head to head: prompts for one of you or both of you, never a crew. ("The home team's colors" is fine.) */
const CREW_WORDS = /\b(crew|crews|teammates?|your team|whole team|your group|the group|everyone in|everyone)\b/i;
export const fitsTwo = (p: Pick<Prompt, 'text'>) => !CREW_WORDS.test(p.text);
/** Both players in one shot only works when the prompt says how it's taken. */
const BOTH_IN_SHOT = /\b(the two of you|both of you|you two|you both|together)\b/i;
const HOW_TAKEN = /\b(selfie|mirror|reflection|self-timer|timer|ask (someone|a stranger|the bartender|a fan|a server)|someone snap)\b/i;
export const twoCanShoot = (text: string) => !BOTH_IN_SHOT.test(text) || HOW_TAKEN.test(text);
/** A title that says it's two people ("date nite", "anniversary trip"). */
export const soundsLikeTwo = (title?: string | null) =>
	/\b(date|dates|couples?|two of us|us two|just us|honeymoon|anniversary|babymoon|valentines?)\b/i.test(title ?? '');
/** How many are playing: what the host picked, or two when the game's name says so. */
export const playersFor = (s: Pick<GameSettings, 'players' | 'title'>): GameSettings['players'] => s.players ?? (soundsLikeTwo(s.title) ? 'two' : undefined);
/** Explicit poses stay at home parties and weekend games: never at a bar or out alone. */
const fitsSetting = (p: Pick<Prompt, 'privateOnly'>, occasion?: GameSettings['occasion']) => !p.privateOnly || occasion === 'party' || occasion === 'weekend';

export function eligiblePrompts(settings: Pick<GameSettings, 'rating' | 'packs' | 'destination'> & Partial<Pick<GameSettings, 'occasion' | 'players' | 'title'>>, pool: Prompt[] = library): Prompt[] {
	const two = playersFor({ players: settings.players, title: settings.title ?? '' }) === 'two';
	return pool.filter(
		(p) =>
			settings.packs.includes(p.pack) &&
			ratingAllowed(p.rating, settings.rating) &&
			(p.location !== 'destination' || !!settings.destination) &&
			(settings.occasion !== 'solo' || fitsSolo(p)) &&
			(!two || (fitsTwo(p) && (!!p.duo || twoCanShoot(p.text)))) &&
			fitsSetting(p, settings.occasion)
	);
}

export function toGamePrompt(p: Prompt, settings: Pick<GameSettings, 'destination'>): GamePrompt {
	const { location, ...rest } = p;
	let place = null;
	if (location === 'destination') place = settings.destination;
	else if (location !== 'anywhere') place = location;
	return { ...rest, place, points: tuning.points[p.difficulty] };
}

/** No more than two of the same type in a row. */
function spreadTypes(list: Prompt[]): Prompt[] {
	const out: Prompt[] = [];
	const rest = [...list];
	while (rest.length) {
		const last2 = out.slice(-2).map((p) => p.type);
		const blocked: PromptType | null = last2.length === 2 && last2[0] === last2[1] ? last2[0] : null;
		const idx = rest.findIndex((p) => p.type !== blocked);
		out.push(rest.splice(idx === -1 ? 0 : idx, 1)[0]);
	}
	return out;
}

/**
 * Pick `count` prompts: about 50% easy, 35% medium, 15% hard; open with two easy
 * ones so everyone scores in the first five minutes; spread prompt types.
 */
export function buildPromptList(settings: GameSettings, rand: () => number = Math.random, pool: Prompt[] = library, exclude: string[] = []): GamePrompt[] {
	// Road trips with a planned route: some prompts are set at towns and landmarks
	// along the drive (they open as you get close); the rest come from the library.
	// Solo explorer: one prompt per real place nearby; the library tops up if there are too few.
	// Adult solo outings: about half real places, half from the adult packs.
	const adultSolo = settings.occasion === 'solo' && (settings.rating === '21plus' || settings.rating === '18plus');
	const places = soloPrompts(adultSolo ? { ...settings, promptCount: Math.ceil(settings.promptCount / 2) } : settings);
	if (places.length) {
		const rest = places.length < settings.promptCount ? buildPromptList({ ...settings, explore: null, promptCount: settings.promptCount - places.length }, rand, pool, exclude) : [];
		return [...places, ...rest];
	}
	const along = routePrompts(settings);
	if (along.length) {
		const rest = buildPromptList({ ...settings, route: null, promptCount: settings.promptCount - along.length }, rand, pool, exclude);
		return [...rest, ...along];
	}
	// Pride pack: a prompt at each LGBTQ+ spot the host added.
	const atSpots = spotPrompts(settings);
	if (atSpots.length) {
		const rest = buildPromptList({ ...settings, spots: null, promptCount: Math.max(1, settings.promptCount - atSpots.length) }, rand, pool, exclude);
		return [...rest.slice(0, 2), ...atSpots, ...rest.slice(2)];
	}
	// Night out and party with a place picked: a few prompts set at that place.
	const atVenue = venuePrompts(settings);
	if (atVenue.length) {
		const rest = buildPromptList({ ...settings, destination: null, promptCount: settings.promptCount - atVenue.length }, rand, pool, exclude);
		return [...rest.slice(0, 2), ...atVenue, ...rest.slice(2)];
	}
	const eligible = shuffle(eligiblePrompts(settings, pool).filter((p) => !exclude.includes(p.id)), rand);
	const want: Record<Difficulty, number> = {
		hard: Math.round(settings.promptCount * tuning.difficultyMix.hard),
		medium: Math.round(settings.promptCount * tuning.difficultyMix.medium),
		easy: 0
	};
	want.easy = settings.promptCount - want.hard - want.medium;
	const picked: Prompt[] = [];
	for (const d of ['easy', 'medium', 'hard'] as Difficulty[]) {
		picked.push(...eligible.filter((p) => p.difficulty === d).slice(0, want[d]));
	}
	// top up from whatever is left if a difficulty ran short
	for (const p of eligible) {
		if (picked.length >= settings.promptCount) break;
		if (!picked.includes(p)) picked.push(p);
	}
	const easy = picked.filter((p) => p.difficulty === 'easy');
	const opening = easy.slice(0, 2);
	const body = spreadTypes(shuffle(picked.filter((p) => !opening.includes(p)), rand));
	return [...opening, ...body].slice(0, settings.promptCount).map((p) => toGamePrompt(p, settings));
}

/** Swap one prompt for another eligible one of the same difficulty if possible. */
export function swapPrompt(settings: GameSettings, current: GamePrompt[], id: string, rand: () => number = Math.random, pool: Prompt[] = library): GamePrompt[] {
	const target = current.find((p) => p.id === id);
	if (!target) return current;
	if (isVenuePrompt(target) && settings.destination) {
		const i = Number(target.id.match(/^venue-(\d+)/)?.[1] ?? 0);
		const variant = (Number(target.id.match(/-v(\d+)$/)?.[1] ?? 0) + 1) % 5;
		const next = venuePrompt(settings, i, variant);
		if (current.some((p) => p.text === next.text)) return current;
		return current.map((p) => (p.id === id ? next : p));
	}
	if ((target.pack === 'solo' || target.pack === 'solo-activity') && settings.explore) {
		// a different place first, else new wording at the same place
		const next = swapSoloPrompt(settings, current, target);
		return next ? current.map((p) => (p.id === id ? next : p)) : current;
	}
	if (isRoutePrompt(target) && settings.route) {
		// same spot, different wording
		const i = settings.route.spots.findIndex((sp) => sp.name === target.place?.name);
		if (i === -1) return current;
		const variant = (Number(target.id.match(/-v(\d+)$/)?.[1] ?? 0) + 1) % 4;
		const next = templatePrompt(settings.route.spots[i], i, settings.rating, variant);
		if (next.text === target.text) return current;
		return current.map((p) => (p.id === id ? next : p));
	}
	const used = new Set(current.map((p) => p.id));
	const options = eligiblePrompts(settings, pool).filter((p) => !used.has(p.id));
	const same = options.filter((p) => p.difficulty === target.difficulty);
	const pickFrom = same.length ? same : options;
	if (!pickFrom.length) return current;
	const next = toGamePrompt(pickFrom[Math.floor(rand() * pickFrom.length)], settings);
	return current.map((p) => (p.id === id ? next : p));
}

/** A host-written prompt. Rated at the game's own rating and kept private to the game. */
export function customPrompt(text: string, settings: GameSettings, id: string): GamePrompt {
	return {
		id,
		text: text.trim().slice(0, 100),
		rating: settings.rating,
		occasions: [settings.occasion],
		type: 'creative',
		difficulty: 'medium',
		source: 'host',
		pack: 'custom',
		place: null,
		points: tuning.points.medium
	};
}

/** Very light personal-detail check for host-written prompts (phone numbers, emails, @handles). */
export function personalDetailIssue(text: string): string | null {
	if (/\b\S+@\S+\.\S+\b/.test(text)) return 'Prompts can\'t include email addresses.';
	if (/(\+?\d[\s-]?){7,}/.test(text)) return 'Prompts can\'t include phone numbers.';
	if (/(^|\s)@\w{2,}/.test(text)) return 'Prompts can\'t include social handles.';
	return null;
}
