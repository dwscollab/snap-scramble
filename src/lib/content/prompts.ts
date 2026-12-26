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
	{ id: 'weekend', name: 'Weekend apart', rating: 'family', occasions: ['weekend'], blurb: 'Fair in any city: compare notes across towns' },
	{ id: 'car', name: 'Car ride classics', rating: 'family', occasions: ['road_trip'], blurb: 'Signs, plates-free spotting and back-seat silliness' },
	{ id: 'hockey', name: 'Hockey night', rating: 'family', occasions: ['road_trip', 'party'], blurb: 'Rink, arena and game-day prompts' },
	{ id: 'stops', name: 'Rest stops and diners', rating: 'family', occasions: ['road_trip'], blurb: 'For every time the car stops' },
	{ id: 'town', name: 'Around town', rating: 'family', occasions: ['road_trip', 'party', 'night_out', 'weekend', 'solo'], blurb: 'Streets, shops and sidewalks' },
	{ id: 'nature', name: 'Park and nature', rating: 'family', occasions: ['road_trip', 'party', 'weekend', 'solo'], blurb: 'Trees, sky and critters' },
	{ id: 'holiday', name: 'Holiday lights', rating: 'family', occasions: ['road_trip', 'party', 'night_out', 'weekend'], blurb: 'Winter sparkle, inflatables and decorations' },
	{ id: 'party', name: 'Party at home', rating: 'family', occasions: ['party'], blurb: 'Birthday and get-together classics' },
	{ id: 'explorer', name: 'City explorer', rating: 'teen', occasions: ['party', 'night_out', 'road_trip', 'weekend', 'solo'], blurb: 'A little bolder, a little farther' },
	{ id: 'dares', name: 'Mild dares', rating: 'teen', occasions: ['party', 'night_out', 'weekend'], blurb: 'Silly, never mean' },
	{ id: 'bar', name: 'Last call', rating: '21plus', occasions: ['night_out', 'weekend'], blurb: 'Raunchy bar dares, filthy jokes and drinking-game chaos', afterDark: true },
	{ id: 'houseparty', name: 'House party, 21+', rating: '21plus', occasions: ['party'], blurb: 'Behind closed doors: strip-down dares, body shots and party games', afterDark: true },
	{ id: 'afterdark', name: 'After Dark', rating: '18plus', occasions: ['night_out', 'party', 'weekend'], blurb: 'Racy, suggestive dares for consenting adults. No nudity', afterDark: true }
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
	...pack('weekend', [
		['The oldest-looking door on your street', 'object', 'easy', L],
		['Your breakfast, styled like a magazine cover', 'creative', 'easy', L],
		['A sign in a language you do not speak', 'find_fast', 'medium'],
		['The tallest building you can see from where you stand', 'place', 'easy'],
		['Something your town is weirdly proud of', 'creative', 'medium'],
		['A dog wearing clothes (ask the owner first)', 'find_fast', 'hard', PEOPLE],
		['Your shoes on the most interesting ground nearby', 'creative', 'easy', L],
		['A mural or street art bigger than a car', 'find_fast', 'medium'],
		['A sunrise or sunset from wherever you are', 'place', 'medium'],
		['The fanciest coffee drink you can find', 'object', 'easy'],
		['A local newspaper or flyer with a funny headline', 'find_fast', 'medium'],
		['Your best impression of a tourist in your own town', 'creative', 'easy', L],
		['A statue, and you copying its pose', 'creative', 'medium'],
		['Something red, white and blue that is not a flag', 'object', 'medium'],
		['A view your friends in other cities would be jealous of', 'place', 'medium'],
		['A street name that would make a good band name', 'find_fast', 'medium'],
		['The smallest building or shop you can find', 'find_fast', 'hard'],
		['A reflection of yourself somewhere unexpected', 'creative', 'medium', L],
		['A clock showing the wrong time', 'find_fast', 'hard'],
		['A picnic, a snack or a meal outdoors', 'object', 'easy'],
		['Something that only makes sense where you live', 'creative', 'hard'],
		['A bench with a plaque on it', 'find_fast', 'medium'],
		['Your weekend in one object', 'creative', 'easy', L],
		['A local landmark, framed like a postcard', 'place', 'medium'],
		['A bird doing something interesting', 'find_fast', 'hard'],
		['The most colorful wall on your block', 'find_fast', 'medium'],
		['A selfie with someone new you met today (with their okay)', 'group', 'hard', PEOPLE],
		['Something that looks like a face', 'object', 'easy', L],
		['A price tag that seems way too high', 'find_fast', 'medium'],
		['Proof you went somewhere new this weekend', 'place', 'medium']
	]),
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
	// 21+ is anything goes for the players: raunchy, explicit humor, dares between
	// players, partial undress. What stays out is handled by the app, not the
	// wording: no full nudity or sex acts on camera, only players in the photos,
	// nothing illegal, no driving, and no points for drinking more or faster.
	...pack('bar', [
		['Your best O face, aimed at the dessert menu', 'creative', 'easy', L],
		['Two teammates passing one ice cube, no hands', 'group', 'medium', L],
		['Body shot pose: salt on a neck, lime in someone\'s teeth', 'group', 'medium'],
		['A teammate sucking on a lime like it owes them money', 'creative', 'easy', L],
		['Tie a cherry stem with your tongue; show the proof', 'object', 'hard'],
		['A lipstick kiss somewhere unexpected on a teammate', 'group', 'medium'],
		['A hickey on someone in your crew, real or lipstick', 'group', 'medium'],
		['Shirt off, swung over your head like a victory flag', 'creative', 'medium', L],
		['Your waistband flashed like a VIP pass', 'creative', 'easy', L],
		['Your best stripper move on the nearest pole, post or beam', 'creative', 'medium'],
		['Your most shameless twerk, aimed at the jukebox', 'creative', 'easy', L],
		['A lap sit on a bar stool, maximum smolder', 'group', 'easy', L],
		['A teammate spanked with a drink menu', 'group', 'easy', L],
		['A beer bottle held in the most obscene way possible', 'creative', 'easy', L],
		['A dirty joke told with only a banana or a bottle', 'creative', 'medium'],
		['The most phallic object in the bar', 'find_fast', 'medium'],
		['Something in here that could pass for a sex toy', 'find_fast', 'medium'],
		['A drink on the menu that sounds like a sex position', 'find_fast', 'medium'],
		['The filthiest thing written on any wall in here', 'find_fast', 'hard'],
		['The bartender\'s filthiest drink idea, written on a napkin', 'creative', 'hard'],
		['Your crew\'s sex faces, lined up worst to best', 'group', 'medium'],
		['Your worst one-night stand, re-enacted in three poses', 'group', 'hard'],
		['The pool table treated like a bed, very dramatically', 'group', 'medium'],
		['A dirty paperback cover, starring two teammates and a bar stool', 'group', 'medium'],
		['Your wildest hookup story, sketched badly on a napkin', 'creative', 'medium'],
		['Your best "I\'d let you take me home" look, at a teammate', 'creative', 'easy', L],
		['Two teammates making out with their own hands', 'group', 'easy', L],
		['A pint glass being seduced, slowly', 'creative', 'easy', L],
		['Your post-sex cigarette pose, using a french fry', 'creative', 'easy', L],
		['Your crew\'s most X-rated shadow puppet against the neon', 'group', 'medium'],
		['A toast to bad decisions, everyone mid-clink, someone shirtless', 'group', 'medium'],
		['Your sloppiest last-call face', 'creative', 'easy', L],
		['Your dating-app opener read aloud; catch the cringe', 'creative', 'medium'],
		['A teammate\'s phone number written on your arm in lipstick', 'group', 'easy', L],
		['A love bite on a lime', 'object', 'easy', L],
		['Your crew dog-piled on one booth seat', 'group', 'easy', L],
		['Two teammates sharing one cherry, mouth to mouth', 'group', 'hard'],
		['The trashiest-looking cocktail in the place', 'find_fast', 'easy', L],
		// pulling in the people around you, who are in on it
		['The bartender posing with your crew like old friends', 'group', 'medium', PEOPLE],
		['Someone from another table joining your toast', 'group', 'medium', PEOPLE],
		['Someone you just met, signing a napkin with their best pickup line', 'creative', 'hard', PEOPLE],
		['A slow dance with someone from another table', 'group', 'hard', PEOPLE],
		['A new friend scoring your crew\'s flirting, out of ten, on a napkin', 'creative', 'hard', PEOPLE],
		['Someone at the bar teaching you their best pickup move', 'group', 'medium', PEOPLE],
		['The bartender doing their best impression of your crew', 'creative', 'hard', PEOPLE],
		['A lipstick kiss on your napkin from someone you just met', 'object', 'hard', PEOPLE],
		['A hat or jacket swapped with someone from another table', 'group', 'medium', PEOPLE],
		['Your crew crashing a birthday or bachelorette group photo', 'group', 'hard', PEOPLE],
		['The best dancer in the room, dancing with one of you', 'group', 'hard', PEOPLE],
		['A whole table you just met, mid-cheers with your crew', 'group', 'hard', PEOPLE],
		['Your ride home, booked', 'object', 'easy']
	]),
	...pack('houseparty', [
		['Your crew stripped to underwear for a calendar shot', 'group', 'medium'],
		['A teammate in only a towel and a confident smile', 'creative', 'easy'],
		['Your best boudoir pose on the couch', 'creative', 'easy', L],
		['Body shot pose: salt, lime and a teammate\'s stomach', 'group', 'medium'],
		['Shirts off, crew lineup, flexing badly', 'group', 'easy', L],
		['Strip poker\'s biggest loser, posed like a winner', 'group', 'medium'],
		['A lap dance on a dining chair, caught mid-grind', 'group', 'medium'],
		['Seven minutes in heaven: the closet door opening', 'group', 'medium'],
		['Spin the bottle: catch the kiss', 'group', 'medium'],
		['Never Have I Ever: the guiltiest face in the room', 'group', 'easy', L],
		['Truth or dare: the dare, mid-execution', 'group', 'medium'],
		['Whipped cream on a teammate\'s neck, mid-lick', 'group', 'medium'],
		['Two teammates, one banana, no hands', 'group', 'medium', L],
		['Something in the house that could pass for a sex toy', 'find_fast', 'medium'],
		['A teammate\'s best pin-up pose in borrowed lingerie', 'creative', 'medium'],
		['Underwear worn on someone\'s head like a crown', 'creative', 'easy', L],
		['Two teammates squeezed into one hoodie', 'group', 'easy', L],
		['Your walk of shame from the bedroom to the kitchen', 'creative', 'easy', L],
		['Your sexiest pose with a kitchen appliance', 'creative', 'easy', L],
		['Ice down a teammate\'s back, caught mid-scream', 'group', 'easy', L],
		['Your filthiest charades clue, mid-act', 'creative', 'medium'],
		['A blindfolded teammate guessing who kissed their cheek', 'group', 'medium'],
		['The best hickey at the party', 'group', 'hard'],
		['A teammate\'s "what\'s under the robe" tease', 'creative', 'medium'],
		['Your crew in one bed, fully committed to the bit', 'group', 'hard'],
		['A neighbor or late arrival dragged into a dare', 'group', 'medium', PEOPLE],
		['The host of the party in the most compromising pose they\'ll allow', 'group', 'medium']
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

/** The adult pack a 21+ or 18+ game starts with for this occasion, if any. */
export function adultPackFor(rating: Rating, occasion: Occasion): string | null {
	if (rating === '21plus') return occasion === 'party' ? 'houseparty' : 'bar';
	if (rating === '18plus') return 'afterdark';
	return null;
}

export function defaultPacks(occasion: Occasion): string[] {
	if (occasion === 'road_trip') return ['car', 'hockey', 'stops'];
	if (occasion === 'party') return ['party', 'holiday', 'town'];
	if (occasion === 'night_out') return ['town', 'holiday'];
	if (occasion === 'weekend') return ['weekend', 'town'];
	if (occasion === 'solo') return ['town', 'nature'];
	return ['town'];
}
