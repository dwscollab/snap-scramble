// Starter prompt library (snap-scramble-prompt-writer). Every prompt is original,
// under 15 words, carries a rating, and follows the hard rules: no real names,
// no strangers without asking, nothing for the driver, nothing that rewards
// drinking more or faster. Adult packs are hidden unless After Dark is on.
import type { Difficulty, Occasion, Prompt, PromptType, Rating } from '$lib/game/types';

export interface Pack {
	id: string;
	name: string;
	rating: Rating;
	occasions: Occasion[];
	blurb: string;
	/** Hidden unless the After Dark prototype unlock is on. */
	afterDark?: boolean;
}

export const packs: Pack[] = [
	{ id: 'car', name: 'Car ride classics', rating: 'family', occasions: ['road_trip'], blurb: 'Signs, plates-free spotting and back-seat silliness' },
	{ id: 'hockey', name: 'Hockey night', rating: 'family', occasions: ['road_trip', 'party'], blurb: 'Rink, arena and game-day prompts' },
	{ id: 'stops', name: 'Rest stops and diners', rating: 'family', occasions: ['road_trip'], blurb: 'For every time the car stops' },
	{ id: 'town', name: 'Around town', rating: 'family', occasions: ['road_trip', 'party', 'night_out'], blurb: 'Streets, shops and sidewalks' },
	{ id: 'nature', name: 'Park and nature', rating: 'family', occasions: ['road_trip', 'party'], blurb: 'Trees, sky and critters' },
	{ id: 'holiday', name: 'Holiday lights', rating: 'family', occasions: ['road_trip', 'party', 'night_out'], blurb: 'Winter sparkle, inflatables and decorations' },
	{ id: 'party', name: 'Party at home', rating: 'family', occasions: ['party'], blurb: 'Birthday and get-together classics' },
	{ id: 'explorer', name: 'City explorer', rating: 'teen', occasions: ['party', 'night_out', 'road_trip'], blurb: 'A little bolder, a little farther' },
	{ id: 'dares', name: 'Mild dares', rating: 'teen', occasions: ['party', 'night_out'], blurb: 'Silly, never mean' },
	{ id: 'bar', name: 'Last call', rating: '21plus', occasions: ['night_out', 'party'], blurb: 'Flirty, cheeky bar and party dares. Never rewards drinking more', afterDark: true },
	{ id: 'afterdark', name: 'After Dark', rating: '18plus', occasions: ['night_out', 'party'], blurb: 'Racy, suggestive dares for consenting adults. No nudity', afterDark: true }
];

type Row = [text: string, type: PromptType, difficulty: Difficulty, extra?: Partial<Prompt>];

function pack(packId: string, rows: Row[]): Prompt[] {
	const p = packs.find((x) => x.id === packId)!;
	return rows.map(([text, type, difficulty, extra], i) => ({
		id: `${packId}-${String(i + 1).padStart(2, '0')}`,
		text,
		rating: p.rating,
		occasions: p.occasions,
		type,
		difficulty,
		location: 'anywhere',
		lightningOk: false,
		involvesPeople: false,
		source: 'library',
		pack: packId,
		...extra
	}));
}

const P = { passengersOnly: true };
const L = { lightningOk: true };
const PEOPLE = { involvesPeople: true };
const DEST = { location: 'destination' as const };

export const library: Prompt[] = [
	...pack('car', [
		['A "Welcome to" sign for a town or state', 'find_fast', 'medium', P],
		['A sign with a number bigger than 100', 'find_fast', 'easy', { ...P, ...L }],
		['The weirdest roadside thing you pass', 'creative', 'medium', P],
		['A cow, horse or any farm animal', 'find_fast', 'medium', P],
		['Your best "are we there yet?" face', 'creative', 'easy', L],
		['Something in the car that is older than you', 'object', 'easy', L],
		['A truck carrying something surprising', 'find_fast', 'hard', P],
		['Three different colors of cars in one shot', 'find_fast', 'medium', P],
		['A water tower', 'find_fast', 'hard', P],
		['Snacks arranged into a smiley face', 'creative', 'easy', L],
		['The longest bridge or tunnel on the trip', 'place', 'medium', P],
		['A road sign with an animal on it', 'find_fast', 'medium', P],
		['Your hand making a shadow puppet on the seat', 'creative', 'easy', L],
		['A billboard with a giant food on it', 'find_fast', 'medium', P]
	]),
	...pack('hockey', [
		['The whole team in one frame with the arena behind you', 'group', 'medium', DEST],
		['Something shaped like a hockey puck', 'object', 'easy', L],
		['Your team\'s best "we just scored" celebration', 'group', 'easy', L],
		['A mascot that isn\'t on a jersey', 'find_fast', 'hard', DEST],
		['The arena\'s biggest sign or marquee', 'place', 'easy', DEST],
		['Someone wearing the home team\'s colors (ask first)', 'find_fast', 'medium', { ...DEST, ...PEOPLE }],
		['The zamboni, ice or rink from your seat', 'place', 'medium', DEST],
		['Your best goalie stance', 'creative', 'easy', L],
		['A foam finger, a rally towel or a noisemaker', 'object', 'medium', DEST],
		['The scoreboard showing a number bigger than 5', 'place', 'hard', DEST],
		['Your snack from the arena, styled like a trophy', 'creative', 'medium', DEST]
	]),
	...pack('stops', [
		['A gas station with a funny name', 'find_fast', 'medium'],
		['The strangest snack for sale', 'object', 'easy', L],
		['A map or "you are here" sign', 'object', 'medium'],
		['Your team mid-stretch after hours in the car', 'group', 'easy', L],
		['A diner sign that glows', 'find_fast', 'hard'],
		['A souvenir nobody needs', 'object', 'medium'],
		['Something with your state\'s shape on it', 'object', 'hard']
	]),
	...pack('town', [
		['A red door', 'find_fast', 'easy', L],
		['A dog out for a walk (ask the owner first)', 'find_fast', 'medium', PEOPLE],
		['A building older than your grandparents', 'place', 'medium'],
		['A mural or painted wall', 'find_fast', 'medium'],
		['A letter from your name on a sign', 'find_fast', 'easy', L],
		['Something that rhymes with "cat"', 'creative', 'medium', L],
		['A clock that shows the right time', 'find_fast', 'hard'],
		['Your team copying a statue\'s pose', 'group', 'medium']
	]),
	...pack('nature', [
		['A leaf bigger than your hand', 'object', 'easy', L],
		['A cloud that looks like an animal', 'creative', 'medium'],
		['A bird (any bird counts)', 'find_fast', 'medium'],
		['Something perfectly round in nature', 'object', 'medium', L],
		['Your team as the tallest tree you can find', 'group', 'easy'],
		['A rock with a face', 'creative', 'hard']
	]),
	...pack('holiday', [
		['A house with way too many lights', 'find_fast', 'easy'],
		['An inflatable decoration', 'find_fast', 'medium'],
		['A snowman, real or not', 'find_fast', 'medium'],
		['Your best ugly-sweater pose (no sweater needed)', 'creative', 'easy', L],
		['Lights in a color you can\'t name', 'creative', 'hard']
	]),
	...pack('party', [
		['The birthday person\'s best surprised face', 'group', 'easy', PEOPLE],
		['Something blue in the kitchen', 'object', 'easy', L],
		['A human pyramid of three or more (safely, on the floor)', 'group', 'hard', PEOPLE],
		['Your team as a band album cover', 'creative', 'medium'],
		['A balloon somewhere it shouldn\'t be', 'creative', 'medium', L],
		['The messiest plate at the party', 'object', 'easy', L],
		['Someone mid-laugh (with their OK)', 'group', 'medium', PEOPLE],
		['A reflection of the whole team', 'creative', 'hard']
	]),
	...pack('explorer', [
		['A street performer (with their OK)', 'find_fast', 'hard', PEOPLE],
		['A stairway with more than 20 steps', 'place', 'medium'],
		['The tallest building you can see', 'place', 'easy'],
		['A doorway you would never knock on', 'creative', 'medium'],
		['Your team recreating a movie poster pose', 'group', 'medium']
	]),
	...pack('dares', [
		['Your most dramatic slow-motion walk', 'creative', 'easy', L],
		['High-five a statue', 'creative', 'medium'],
		['The team frozen mid-dance move', 'group', 'easy', L],
		['Your best impression of a pigeon', 'creative', 'easy', L],
		['A selfie with something taller than a bus', 'find_fast', 'medium']
	]),
	// 21+: bold night-out energy. Innuendo, flirting and dares stay inside the group;
	// anyone outside it only with permission. Drinking themes are fine, but nothing
	// rewards drinking more or faster, and every prompt can be skipped.
	...pack('bar', [
		['The most flirtatious cocktail garnish in the room', 'object', 'easy', L],
		['Your best "come here often?" face, aimed at a teammate', 'creative', 'easy', L],
		['Two teammates sharing one drink with two straws', 'group', 'easy', L],
		['A drink name that would make your mom blush', 'find_fast', 'medium'],
		['A sign that sounds dirty out of context', 'find_fast', 'medium'],
		['The most innuendo-packed item on the menu', 'find_fast', 'medium'],
		['Your cheesiest pickup line on a napkin, delivered to a teammate', 'creative', 'medium'],
		['Your crew posed like a steamy romance novel cover', 'group', 'medium'],
		['A teammate serenading you, straw for a microphone', 'creative', 'easy', L],
		['Your smolder over the rim of a glass', 'creative', 'easy', L],
		['Your sultriest bar-stool pose', 'creative', 'easy', L],
		['A slow dance with a teammate to whatever is playing', 'group', 'medium', L],
		['A perfume ad, starring two teammates and one cocktail', 'creative', 'medium'],
		['A teammate whispering a scandalous secret (made up is fine)', 'group', 'easy', L],
		['Your worst flirting body language, demonstrated', 'group', 'easy', L],
		['Your crew\'s best "we are definitely not on a date" photo', 'group', 'easy', L],
		['Your crew re-creating an awkward first-date photo', 'group', 'medium', L],
		['Your fake engagement announcement, ring made from a straw wrapper', 'group', 'medium'],
		['Your "walk of shame" strut, fully dressed and very proud', 'creative', 'medium'],
		['Your most convincing "I am totally sober" face', 'creative', 'easy', L],
		['Something on tap you\'d never say out loud to your boss', 'find_fast', 'medium'],
		['The most ridiculous-looking drink in the room', 'find_fast', 'easy', L],
		['A love note to the jukebox, left on a napkin', 'creative', 'medium'],
		['Your crew as a boy band or girl group, reunion tour', 'group', 'medium'],
		['A slow-motion bar fight, nobody touching anybody', 'group', 'medium'],
		['Two teammates arm-wrestling over the last fry', 'group', 'easy', L],
		['A dartboard bullseye, or your most confident miss', 'object', 'medium'],
		['A teammate signing a napkin like a famous celebrity', 'creative', 'easy', L],
		['The most dramatic toast, glass raised, mid-sentence', 'group', 'easy', L],
		['Every glass in the crew clinking at once', 'group', 'easy', L],
		['A drink that matches a teammate\'s personality', 'creative', 'medium'],
		['A neon sign that could be your dating profile headline', 'find_fast', 'medium'],
		['A stranger\'s best pickup line, written down with permission', 'creative', 'hard', PEOPLE],
		['The bartender\'s honest review of your crew, with permission', 'creative', 'hard', PEOPLE],
		['A bachelor or bachelorette sash on someone else, with permission', 'find_fast', 'hard', PEOPLE],
		['A stranger\'s tattoo with a story, with permission', 'find_fast', 'hard', PEOPLE],
		['Your crew\'s "lights just came on at last call" faces', 'group', 'hard'],
		['A glass of water, because hydration is hot', 'object', 'easy', L],
		['Your ride home, booked (show the screen)', 'object', 'easy']
	]),
	// 18+: racier and suggestive, between consenting adults in the game. No nudity, no
	// sex acts, nothing intimate on camera, nothing with strangers, always skippable.
	...pack('afterdark', [
		['A kiss on the cheek, caught at the perfect angle', 'group', 'easy', L],
		['Your bedroom eyes, aimed straight at the camera', 'creative', 'easy', L],
		['Your most scandalous pose with a banana', 'creative', 'easy', L],
		['Something shaped a little too suggestively', 'find_fast', 'medium'],
		['Something that looks naughty but absolutely isn\'t', 'find_fast', 'medium'],
		['Something wet, something hard and something long, in one photo', 'find_fast', 'hard'],
		['The naughtiest emoji pair, made with real objects', 'creative', 'medium'],
		['A dramatic dip, like the last scene of a romance movie', 'group', 'medium', L],
		['A teammate sitting on another\'s lap, both trying not to laugh', 'group', 'easy', L],
		['Your filthiest pickup line, whispered; catch the reaction', 'group', 'easy', L],
		['A teammate whispering something that makes another blush', 'group', 'medium', L],
		['A fake hickey, drawn on with lipstick', 'creative', 'medium'],
		['A love letter to a teammate, written in lipstick on a napkin', 'creative', 'medium'],
		['The spiciest truth a teammate will write on a napkin', 'creative', 'medium'],
		['Your sexiest pose with a piece of furniture', 'creative', 'easy', L],
		['A slow, seductive removal of exactly one sock', 'creative', 'easy', L],
		['A smoldering hair flip, maximum seduction', 'creative', 'easy', L],
		['A Victorian-scandal photo of a teammate\'s bare ankle', 'creative', 'easy', L],
		['Your "I just got lucky" walk', 'creative', 'easy', L],
		['Your crew\'s sultriest calendar shoot, fully clothed', 'group', 'medium'],
		['A romance novel cover, one button undone, maximum drama', 'group', 'medium'],
		['Two teammates staring into each other\'s eyes, way too intensely', 'group', 'easy', L],
		['Two teammates fake-flirting at maximum cringe', 'group', 'easy', L],
		['Spin a bottle; the winner gets a kiss on the hand', 'group', 'medium'],
		['A blindfolded teammate guessing the snack another feeds them', 'group', 'medium'],
		['Your crew spelling a cheeky word with your bodies', 'group', 'hard'],
		['A staged "morning after" group photo, everyone fully dressed', 'group', 'medium'],
		['A teammate\'s best "walk of shame" outfit, borrowed from the crew', 'creative', 'hard'],
		['Your best impression of a steamy perfume ad, solo', 'creative', 'easy', L],
		['The most suggestive thing on the menu, ordered with a straight face', 'find_fast', 'hard']
	])
];

export function packsFor(rating: Rating, occasion: string, afterDark: boolean): Pack[] {
	return packs.filter((p) => {
		if (p.afterDark && !afterDark) return false;
		if (!p.occasions.includes(occasion as Occasion)) return false;
		if (p.rating === 'family' || p.rating === 'teen') return rating !== 'family' || p.rating === 'family';
		return p.rating === rating;
	});
}

export function defaultPacks(occasion: Occasion): string[] {
	if (occasion === 'road_trip') return ['car', 'hockey', 'stops'];
	if (occasion === 'party') return ['party', 'holiday', 'town'];
	if (occasion === 'night_out') return ['town', 'holiday'];
	return ['town'];
}
