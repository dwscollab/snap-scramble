// Solo explorer: one prompt per real place near you, shaped by what you're out
// to do (read from the game name, like "Mountain biking at Montaña de Oro").
// Pure; unit tested.
import { ratingAllowed, tuning } from './config';
import { spreadPick } from './route';
import { asMystery, isMystery, mysteryCount } from './mystery';
import type { Difficulty, GamePrompt, GameSettings, PromptType, Rating, SoloPlace } from './types';

const name = (n: string) => n.replace(/\s*\(demo[^)]*\)/i, '').trim();
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

type Template = { text: (n: string) => string; type: PromptType };
type Row = [text: string, type: PromptType, difficulty: Difficulty];

/** What you're out to do, which places fit it, and prompts for the activity itself. */
export interface SoloActivity {
	id: 'general' | 'bike' | 'hike' | 'food' | 'art' | 'shop' | 'water';
	label: string;
	/** Google Places types to look for (Places API New, table A). */
	types: string[];
	/** Prompts about the activity that work anywhere on the outing. */
	prompts: Row[];
}

const OUTDOOR = ['park', 'hiking_area', 'national_park', 'state_park', 'tourist_attraction', 'historical_landmark'];

export const activities: SoloActivity[] = [
	{
		id: 'bike',
		label: 'Biking',
		types: OUTDOOR,
		prompts: [
			['Mud on your tires as proof of a real ride', 'object', 'easy'],
			['Your bike at the best view on the trail', 'place', 'medium'],
			['The gnarliest root or rock you rode over', 'find_fast', 'medium'],
			['A trail sign with a difficulty rating', 'find_fast', 'medium'],
			['Your bike leaning on something photogenic', 'creative', 'easy'],
			['Your victory pose at the top, stopped safely', 'creative', 'medium'],
			['Wildlife spotted from the trail', 'find_fast', 'hard'],
			['Your post-ride snack, styled like a trophy', 'object', 'easy']
		]
	},
	{
		id: 'hike',
		label: 'Hiking',
		types: OUTDOOR,
		prompts: [
			['Your boots at the highest point you reached', 'place', 'medium'],
			['A trail marker, blaze or cairn', 'find_fast', 'medium'],
			['The best view of the day, with you in it', 'place', 'medium'],
			['A tree older than the trail', 'find_fast', 'medium'],
			['The trail disappearing around a bend', 'creative', 'easy'],
			['A wildlife sighting, at a respectful distance', 'find_fast', 'hard'],
			['Your trail snack with the view behind it', 'object', 'easy'],
			['Proof of a stream, creek or waterfall', 'find_fast', 'hard']
		]
	},
	{
		id: 'water',
		label: 'Beach or water',
		types: ['beach', 'marina', 'park', 'tourist_attraction', 'historical_landmark'],
		prompts: [
			['Your footprints in the sand or a wet path', 'creative', 'easy'],
			['A boat with a name worth a story', 'find_fast', 'medium'],
			['The tide line, waterline or shore up close', 'place', 'easy'],
			['A shell, stone or driftwood worth keeping (photo only)', 'object', 'medium'],
			['A bird that clearly runs this beach', 'find_fast', 'medium'],
			['The water and sky in one perfect line', 'creative', 'medium']
		]
	},
	{
		id: 'food',
		label: 'Food and coffee',
		types: ['cafe', 'bakery', 'ice_cream_shop', 'restaurant', 'tourist_attraction', 'historical_landmark'],
		prompts: [
			['The best-looking thing you ate today, styled for a cookbook', 'object', 'easy'],
			['A menu item you had to ask about', 'find_fast', 'medium'],
			['Latte art, sprinkles or a perfect crust, up close', 'object', 'medium'],
			['A chalkboard menu with personality', 'find_fast', 'medium'],
			['Your table, shot from directly above', 'creative', 'easy'],
			['The local specialty, mid-first-bite', 'object', 'medium']
		]
	},
	{
		id: 'art',
		label: 'Art and history',
		types: ['museum', 'art_gallery', 'historical_landmark', 'tourist_attraction', 'performing_arts_theater'],
		prompts: [
			['A plaque with a date older than your grandparents', 'find_fast', 'medium'],
			['Street art or a mural with real skill behind it', 'find_fast', 'medium'],
			['A statue, and you copying its pose', 'creative', 'easy'],
			['Architecture details nobody looks up to see', 'creative', 'medium'],
			['A doorway older than the street around it', 'find_fast', 'hard']
		]
	},
	{
		id: 'shop',
		label: 'Shops and markets',
		types: ['book_store', 'shopping_mall', 'bakery', 'cafe', 'tourist_attraction', 'historical_landmark'],
		prompts: [
			['A staff pick with a title that describes your day', 'find_fast', 'medium'],
			['The strangest thing for sale today', 'find_fast', 'easy'],
			['A shop window display that tells a whole story', 'find_fast', 'medium'],
			['A hand-lettered sign worth framing', 'find_fast', 'medium'],
			['Your best find of the day, styled like a product shot', 'object', 'easy']
		]
	}
];

/** Default: landmarks, culture and fun local businesses. Never religious places (filtered on the server unless historic). */
export const generalActivity: SoloActivity = {
	id: 'general',
	label: 'Exploring',
	types: ['historical_landmark', 'tourist_attraction', 'museum', 'art_gallery', 'park', 'book_store', 'ice_cream_shop', 'bakery', 'cafe', 'movie_theater', 'bowling_alley', 'amusement_park', 'zoo', 'aquarium', 'performing_arts_theater'],
	prompts: []
};

/** Added to the general mix for 21+ outings. */
export const nightlifeTypes = ['bar', 'pub', 'wine_bar', 'night_club'];

const ACTIVITY_WORDS: [SoloActivity['id'], RegExp][] = [
	['bike', /\b(bik(e|es|ing)|cycl\w*|mtb|mountain bik\w*|ride|riding)\b/i],
	['hike', /\b(hik(e|es|ing)|trail\w*|trek\w*|walk(s|ing)?|ramble)\b/i],
	['water', /\b(beach\w*|surf\w*|kayak\w*|paddl\w*|swim\w*|harbor|harbour|pier|boat\w*|lake)\b/i],
	['food', /\b(food|eat\w*|coffee|caf[eé]s?|brunch|lunch|dinner|taco\w*|pizza|bak\w*|dessert|ice cream|donut\w*)\b/i],
	['art', /\b(art|arts|museum\w*|galler\w*|histor\w*|architecture|mural\w*)\b/i],
	['shop', /\b(shop\w*|thrift\w*|vintage|antique\w*|market\w*|book\w*|records?)\b/i]
];

/** Read what someone's out to do from the game name. A generic name gives the general mix. */
export function soloActivity(title: string): SoloActivity {
	for (const [id, re] of ACTIVITY_WORDS) if (re.test(title)) return activities.find((a) => a.id === id)!;
	return generalActivity;
}

// --- prompts per kind of place (written to one person: "you") ---
/** "Pismo Beach's", "Los Osos'". */
export const poss = (n: string) => (/s$/i.test(n) ? `${n}'` : `${n}'s`);
const byKind: [RegExp, Template[]][] = [
	[/park|trail|hiking|garden|forest|preserve|reserve|beach|lookout|national|state/i, [
		{ text: (n) => `The best view in ${n}, with you in it`, type: 'place' },
		{ text: (n) => (/trail|trailhead/i.test(n) ? `The ${n} sign, with you beside it` : `${poss(n)} sign or trailhead, with you beside it`), type: 'place' },
		{ text: (n) => `The oldest-looking tree in ${n}`, type: 'find_fast' },
		{ text: (n) => `A perfect picnic spot in ${n}`, type: 'creative' },
		{ text: (n) => `Something living in ${n} that isn't a person`, type: 'find_fast' }
	]],
	[/museum|gallery|theater|theatre|cultural/i, [
		{ text: (n) => `${poss(n)} entrance, framed like a movie poster`, type: 'creative' },
		{ text: (n) => `The marquee, banner or sign at ${n}`, type: 'place' },
		{ text: (n) => `Your best art-critic face outside ${n}`, type: 'creative' },
		{ text: (n) => `The most dramatic architectural detail at ${n}`, type: 'creative' }
	]],
	[/caf[eé]|coffee|bakery|ice cream|restaurant|dessert|donut/i, [
		{ text: (n) => `The best-looking thing at ${n}, styled for a cookbook`, type: 'object' },
		{ text: (n) => `${poss(n)} sign, with your order in hand`, type: 'place' },
		{ text: (n) => `The menu item at ${n} you'd never dare order`, type: 'find_fast' },
		{ text: (n) => `Your first bite at ${n}, mid-bite`, type: 'object' }
	]],
	[/book|record|shop|store|market|mall/i, [
		{ text: (n) => `A staff pick at ${n} that describes your day`, type: 'find_fast' },
		{ text: (n) => `The strangest thing for sale at ${n}`, type: 'find_fast' },
		{ text: (n) => `${poss(n)} window display, shot like a magazine`, type: 'creative' }
	]],
	[/\b(bar|pub|night ?club|lounge|wine bar|cocktail|brewery|taproom)\b/i, [
		{ text: (n) => `${poss(n)} sign, with you posing like you own the place`, type: 'place' },
		{ text: (n) => `The bartender's pick at ${n}, styled like an ad`, type: 'object' },
		{ text: (n) => `The wildest thing on the walls at ${n}`, type: 'find_fast' },
		{ text: (n) => `Your best dance move at ${n}`, type: 'creative' }
	]],
	[/bowling|amusement|arcade|cinema|movie|zoo|aquarium/i, [
		{ text: (n) => `The sign at ${n}, with your best tourist pose`, type: 'place' },
		{ text: (n) => `The most fun-looking moment at ${n}`, type: 'creative' },
		{ text: (n) => `Your victory pose at ${n}`, type: 'creative' }
	]]
];
const landmark: Template[] = [
	{ text: (n) => `${n}, framed like a vintage postcard`, type: 'creative' },
	{ text: (n) => `The plaque, date or sign at ${n}`, type: 'find_fast' },
	{ text: (n) => `The most interesting detail at ${n}`, type: 'creative' },
	{ text: (n) => `${n}, with you in the frame`, type: 'place' },
	{ text: (n) => `${n} from an angle nobody else shoots`, type: 'creative' }
];
function templatesFor(kind: string | undefined, rating: Rating): Template[] {
	// bar prompts are 21+, so below that a bar or brewery gets the landmark ideas
	if (isBar(kind) && rating !== '21plus') return landmark;
	return byKind.find(([re]) => re.test(kind ?? ''))?.[1] ?? landmark;
}

const isBar = (kind?: string) => /\b(bar|pub|night ?club|lounge|wine bar|cocktail|brewery|taproom)\b/i.test(kind ?? '');

export const soloPromptId = (p: SoloPlace) => `solo-${hash(p.placeId ?? p.name).toString(36)}`;
export const isSoloPrompt = (p: GamePrompt) => p.pack === 'solo';

/** Farther places are harder. */
function difficultyFor(km: number): Difficulty {
	return km < 0.8 ? 'easy' : km < 2.4 ? 'medium' : 'hard';
}

/** How close a photo must be to count: parks and gardens are bigger. */
export function placeRadiusKm(kind?: string): number {
	return /park|garden|zoo|campus|beach|trail|hiking|preserve|forest/i.test(kind ?? '') ? tuning.solo.parkRadiusKm : tuning.solo.placeRadiusKm;
}

export function soloPrompt(place: SoloPlace, rating: Rating, variant = 0, text?: string): GamePrompt {
	const bank = templatesFor(place.kind, rating);
	const t = bank[(hash(place.name) + variant) % bank.length];
	const difficulty = difficultyFor(place.km);
	return {
		id: soloPromptId(place) + (variant ? `-v${variant}` : ''),
		text: text ?? t.text(name(place.name)),
		rating: isBar(place.kind) && rating === '21plus' ? '21plus' : ratingAllowed('family', rating) ? 'family' : rating,
		occasions: ['solo'],
		type: t.type,
		difficulty,
		source: text ? 'ai' : 'library',
		pack: 'solo',
		place: { name: place.name, lat: place.lat, lng: place.lng, radiusKm: placeRadiusKm(place.kind), placeId: place.placeId, kind: place.kind, ...(place.vibe ? { vibe: place.vibe } : {}) },
		fact: place.fact ?? null,
		points: tuning.points[difficulty]
	};
}

/** An activity prompt (works anywhere on the outing). */
export function activityPrompt(activity: SoloActivity, i: number): GamePrompt {
	const [text, type, difficulty] = activity.prompts[i % activity.prompts.length];
	return { id: `solo-${activity.id}-${i}`, text, rating: 'family', occasions: ['solo'], type, difficulty, source: 'library', pack: 'solo-activity', place: null, points: tuning.points[difficulty] };
}

/**
 * One prompt per place, spread from near to far. With an activity in the game
 * name, about a third of the list is about the activity itself.
 */
export function soloPrompts(settings: Pick<GameSettings, 'occasion' | 'explore' | 'promptCount' | 'rating' | 'title'>): GamePrompt[] {
	if (settings.occasion !== 'solo' || !settings.explore?.places.length) return [];
	const activity = soloActivity(settings.title ?? '');
	const nActivity = activity.prompts.length ? Math.min(activity.prompts.length, Math.round(settings.promptCount / 3)) : 0;
	const byDistance = [...settings.explore.places].sort((a, b) => a.km - b.km);
	// vary the wording, so two landmarks don't both get "The plaque, date or sign at ..."
	const usedShapes = new Set<string>();
	const places = spreadPick(byDistance, settings.promptCount - nActivity).map((p) => {
		for (let v = 0; v < 5; v++) {
			const next = soloPrompt(p, settings.rating, v);
			const shape = next.text.replace(name(p.name), '#');
			if (!usedShapes.has(shape)) {
				usedShapes.add(shape);
				return next;
			}
		}
		return soloPrompt(p, settings.rating);
	});
	// a mystery spot or two: halfway out and the farthest place
	const m = mysteryCount(places.length);
	const at = m === 2 ? [Math.floor(places.length / 2), places.length - 1] : m === 1 ? [places.length - 1] : [];
	at.forEach((idx, k) => (places[idx] = asMystery(places[idx], k)));
	const extra = Array.from({ length: nActivity }, (_, i) => activityPrompt(activity, i));
	// mix the activity prompts in among the places
	const out: GamePrompt[] = [];
	const step = extra.length ? Math.max(1, Math.floor(places.length / extra.length)) : Infinity;
	places.forEach((p, i) => {
		out.push(p);
		if ((i + 1) % step === 0 && extra.length) out.push(extra.shift()!);
	});
	return [...out, ...extra];
}

/** Swap a solo prompt: a different place first, else new wording at the same place. */
export function swapSoloPrompt(settings: Pick<GameSettings, 'explore' | 'rating' | 'title'>, current: GamePrompt[], target: GamePrompt): GamePrompt | null {
	if (!settings.explore) return null;
	const used = new Set(current.map((p) => p.place?.name).filter(Boolean));
	if (target.pack === 'solo-activity') {
		const activity = soloActivity(settings.title ?? '');
		const usedText = new Set(current.map((p) => p.text));
		const i = activity.prompts.findIndex(([t]) => !usedText.has(t));
		return i === -1 ? null : activityPrompt(activity, i);
	}
	const fresh = [...settings.explore.places].sort((a, b) => a.km - b.km).find((pl) => !used.has(pl.name));
	if (fresh) return isMystery(target) ? asMystery(soloPrompt(fresh, settings.rating), 1) : soloPrompt(fresh, settings.rating);
	if (isMystery(target)) return null;
	const place = settings.explore.places.find((pl) => pl.name === target.place?.name);
	if (!place) return null;
	const variant = (Number(target.id.match(/-v(\d+)$/)?.[1] ?? 0) + 1) % 5;
	const next = soloPrompt(place, settings.rating, variant);
	return next.text === target.text ? null : next;
}

/** Straight-line distance in km. */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
	const r = Math.PI / 180;
	const dLat = (b.lat - a.lat) * r;
	const dLng = (b.lng - a.lng) * r;
	const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
	return 12742 * Math.asin(Math.sqrt(h));
}

const MUNDANE = /^(gas_station|parking|car_repair|car_wash|atm|bank|lodging|hotel|motel|hospital|doctor|dentist|pharmacy|school|primary_school|secondary_school|university|post_office|police|fire_station|courthouse|local_government_office|cemetery|funeral_home|storage|insurance_agency|real_estate_agency|lawyer|accounting|supermarket|grocery_store|convenience_store)$/;

/**
 * Can the app suggest this place in any game? Historic landmarks and fun local
 * spots only: no religious places unless historic, and nothing mundane.
 */
export function suggestable(types: string[]): boolean {
	if (!keepPlace(types)) return false;
	const historic = types.some((t) => /historical_landmark|historical_place|monument|cultural_landmark|tourist_attraction/.test(t));
	return historic || !types.some((t) => MUNDANE.test(t));
}

/** Religious places are left out unless they are also historic landmarks. */
export function keepPlace(types: string[]): boolean {
	const religious = types.some((t) => /church|place_of_worship|mosque|synagogue|hindu_temple|buddhist_temple|temple|cathedral|chapel|shrine/.test(t));
	const historic = types.some((t) => /historical_landmark|historical_place|monument|cultural_landmark/.test(t));
	return !religious || historic;
}

/** Demo places around a point, for the phone-only demo. Their facts say they're placeholders. */
export function demoPlaces(center: { lat: number; lng: number }, radiusKm: number, activity: SoloActivity = generalActivity, nightlife = false): SoloPlace[] {
	const outdoor: [string, string][] = [
		['Ridge Trailhead', 'Hiking area'],
		['Lookout Point', 'Tourist attraction'],
		['Creek Loop', 'Hiking area'],
		['Old Ranger Station', 'Historical landmark'],
		['Oak Grove', 'Park'],
		['Summit Bench', 'Tourist attraction'],
		['Canyon Overlook', 'Tourist attraction'],
		['Meadow Picnic Area', 'Park']
	];
	const general: [string, string][] = [
		['Old Mill', 'Historical landmark'],
		['Riverside Park', 'Park'],
		['Corner Bookshop', 'Book store'],
		['Clock Tower', 'Tourist attraction'],
		['Scoop Shop', 'Ice cream shop'],
		['History Museum', 'Museum'],
		['Train Depot', 'Historical landmark'],
		['Rose Garden', 'Park'],
		['Lanes and Games', 'Bowling alley'],
		['Hilltop Lookout', 'Tourist attraction']
	];
	const bars: [string, string][] = [
		['The Velvet Lounge', 'Bar'],
		['Dockside Pub', 'Pub'],
		['Neon Room', 'Night club']
	];
	const names = activity.id === 'bike' || activity.id === 'hike' ? outdoor : nightlife ? [...general.slice(0, 7), ...bars] : general;
	return names.map(([n, kind], i) => {
		const angle = (i / names.length) * 2 * Math.PI;
		const km = radiusKm * (0.15 + 0.08 * i);
		const lat = center.lat + (km / 111) * Math.cos(angle);
		const lng = center.lng + (km / (111 * Math.cos((center.lat * Math.PI) / 180))) * Math.sin(angle);
		return { name: `${n} (demo)`, lat, lng, kind, km, fact: { text: 'In a real game, a short fact about this place from Google or Wikipedia shows here.', source: 'Demo' } };
	});
}
