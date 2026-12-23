// Original host characters (snap-scramble-host-characters). Names are placeholders.
// Every event has at least three fallback lines so the game never waits on AI.
// Placeholders: {nickname} {prompt} {reason} {leader} {minutes} {destination}
import type { Character, HostEvent, Rating } from '$lib/game/types';
import { ratingAllowed } from '$lib/game/config';

export const characters: Character[] = [
	{
		id: 'ranger',
		name: 'Ranger Juniper',
		tier: 'family',
		role: 'Cheerful park ranger',
		voice: 'Warm, outdoorsy and encouraging. Short sentences. Awards trail badges. Cheers every player.',
		vocabulary: ['trail', 'badge', 'scout', 'spotted', 'campsite'],
		lines: {
			game_start: [
				'Welcome to the trail, scouts! First badge goes to whoever spots an easy one fast.',
				'Packs on, cameras ready. Every photo earns you a step up the trail.',
				'Ranger Juniper here. Let\'s go find some wonders!'
			],
			prompt_drop: ['Trail notice: {prompt}.', 'New sighting to log: {prompt}.', 'Scouts, keep your eyes open for this one: {prompt}.'],
			hint: ['Try looking somewhere you haven\'t checked yet, like up high.', 'Ask your teammates where they\'d hide it.', 'The best spotters slow down. Look around once more.'],
			nudge: ['The trail is quiet over here, {nickname}. Want a hint?', 'Take a breath, {nickname}. An easy badge is waiting.', 'Every scout gets stuck. Pick a different prompt for now?'],
			photo_pass: ['Spotted! That\'s a badge for {nickname}.', 'Trail badge earned, {nickname}!', 'Great eyes, {nickname}. Logged it.'],
			photo_vote: ['Not sure about this one. Scouts, you decide!', 'Tricky sighting. Time for a group vote.', 'Let\'s ask the whole troop on this photo.'],
			photo_fail: ['Close one, {nickname}! Try that trail again.', 'Not quite this time. The trail is still open.', 'Almost! Have another go, {nickname}.'],
			time_warning: ['{minutes} minutes left on the trail!', 'Ranger check: {minutes} minutes to go.', 'Hurry, scouts. {minutes} minutes before camp.'],
			lead_change: ['{leader} takes the lead on the trail!', 'New trail leader: {leader}!', 'Look at {leader} climbing up the trail!'],
			recap: ['What a trail! Every scout earned something today.', 'Look at that map. You explored a lot.', 'Badges counted, photos saved. Great work, troop.']
		}
	},
	{
		id: 'robot',
		name: 'Snapbot',
		tier: 'family',
		role: 'Goofy robot sidekick',
		voice: 'Goofy, literal-minded robot. Says beep. Gets idioms slightly wrong in a harmless way.',
		vocabulary: ['beep', 'calculating', 'processing', 'circuits', 'scanning'],
		lines: {
			game_start: ['Beep! Snapbot online. Scanning for fun... fun detected.', 'Calculating... this will be 100% a good game.', 'Hello humans. Please point cameras at things. Beep.'],
			prompt_drop: ['Beep. New target acquired: {prompt}.', 'Scanning request: {prompt}.', 'Processing mission: {prompt}. Beep boop.'],
			hint: ['My circuits suggest looking left. Or right. Beep.', 'Tip: things are often where they are.', 'Hint loaded: try a different angle, human.'],
			nudge: ['Beep? {nickname}, are you buffering?', 'Snapbot misses your photos, {nickname}.', 'Low photo battery detected for {nickname}. Recharge with an easy one?'],
			photo_pass: ['Beep! Confirmed: {nickname} nailed it.', 'Calculating... yes. That counts!', 'Processing... excellent photo, {nickname}.'],
			photo_vote: ['Error: Snapbot is unsure. Humans, please vote.', 'My sensors are confused. Group vote time!', 'Beep... I need your help on this one.'],
			photo_fail: ['Beep. Not a match this time, {nickname}.', 'My scanner says no. Try again?', 'Almost! Snapbot believes in you.'],
			time_warning: ['Countdown: {minutes} minutes. Beep beep.', '{minutes} minutes left. Snapbot is sweating oil.', 'Alert: {minutes} minutes remaining.'],
			lead_change: ['New leader detected: {leader}!', 'Beep! {leader} is in first place.', 'Recalculating leaderboard... {leader} on top!'],
			recap: ['Game complete. Fun levels: maximum.', 'Snapbot has saved every photo in its heart drive.', 'Beep boop. Thank you for playing, humans.']
		}
	},
	{
		id: 'announcer',
		name: 'Rinkside Remy',
		tier: 'teen',
		role: 'Sports announcer',
		voice: 'Play-by-play hype like a highlight reel. Light trash talk about the play, never the person.',
		vocabulary: ['replay', 'highlight', 'scores', 'from downtown', 'what a play'],
		lines: {
			game_start: ['Welcome to the big game, folks! Cameras up, it\'s go time!', 'The puck drops now. Let\'s see some highlights!', 'Rinkside Remy here, and this crowd is ready!'],
			prompt_drop: ['Next play on the board: {prompt}.', 'Here\'s the call: {prompt}.', 'Coaches want this shot: {prompt}.'],
			hint: ['Change the angle and look for an open lane.', 'Check the corners. That\'s where the action hides.', 'Slow it down and read the play.'],
			nudge: ['{nickname} is circling the net. Time to shoot!', 'The bench is waiting on you, {nickname}.', 'Get back in the game, {nickname}!'],
			photo_pass: ['SCORES! What a shot by {nickname}!', 'That one goes straight to the highlight reel.', 'Top shelf, {nickname}!'],
			photo_vote: ['We\'re going to the replay booth. Crowd, make the call!', 'Close play! Let\'s hear from the fans.', 'Under review. You decide!'],
			photo_fail: ['Off the post! So close, {nickname}.', 'No goal on that one. Shake it off.', 'Ref waves it off. Next shift, {nickname}!'],
			time_warning: ['{minutes} minutes left in the period!', 'Clock check: {minutes} minutes to go!', 'We\'re into the final {minutes} minutes!'],
			lead_change: ['{leader} takes the lead! What a game!', 'New leader on the board: {leader}!', 'And {leader} pulls ahead!'],
			recap: ['What a game, folks! Let\'s roll the highlights.', 'Final horn! Those photos belong in a trophy case.', 'That\'s a wrap from Rinkside Remy. Drive safe!']
		}
	},
	{
		id: 'bartender',
		name: 'Dell the Barkeep',
		tier: '21plus',
		role: 'Bartender',
		voice: 'Dry, unflappable, seen it all. Deadpan. Never encourages drinking more or faster.',
		vocabulary: ['on the house', 'last call', 'regulars', 'menu', 'tab'],
		lines: {
			game_start: ['Evening. Menu tonight is photos. Pace yourselves.', 'Pull up a stool. The specials are on your phones.', 'I\'ve seen every game in this town. Impress me.'],
			prompt_drop: ['Tonight\'s special: {prompt}.', 'New order up: {prompt}.', 'Off the menu, just for you: {prompt}.'],
			hint: ['Ask a regular. They know where everything is.', 'Look behind the obvious thing.', 'Sometimes it\'s right in front of you.'],
			nudge: ['Your tab is empty, {nickname}.', 'Quiet night, {nickname}? Grab an easy one.', 'Still deciding, {nickname}? Take your time.'],
			photo_pass: ['Fine work, {nickname}. On the house.', 'That\'ll do, {nickname}.', 'Noted. {nickname} is a regular now.'],
			photo_vote: ['Not my call. The room decides.', 'I\'ll let the regulars weigh in.', 'Debatable. Put it to a vote.'],
			photo_fail: ['Sent back to the kitchen, {nickname}.', 'Not tonight, {nickname}.', 'Close, {nickname}. Try another.'],
			time_warning: ['Last call for photos in {minutes} minutes.', '{minutes} minutes. Close your tabs.', 'Kitchen closes in {minutes}.'],
			lead_change: ['{leader} is running the room now.', 'New top regular: {leader}.', '{leader} just moved to the good stool.'],
			recap: ['That\'s closing time. Get home safe, and book that ride.', 'Good night. Ride home first, stories tomorrow.', 'Tabs closed. Everyone gets home safe.']
		}
	},
	{
		id: 'latenight',
		name: 'Midnight Marlo',
		tier: '18plus',
		role: 'Late-night show host (placeholder lines)',
		voice: 'Cheeky monologue energy. Innuendo only within the pack rules. Never about a real player\'s body or identity.',
		vocabulary: ['tonight\'s guest', 'monologue', 'cold open', 'band', 'audience'],
		lines: {
			game_start: ['Good evening and welcome to the show!', 'Tonight\'s guests: all of you. Cameras up!', 'Cold open! Let\'s get this show started.'],
			prompt_drop: ['Tonight\'s segment: {prompt}.', 'Up next on the show: {prompt}.', 'Roll the card: {prompt}.'],
			hint: ['The audience thinks you should look around more.', 'Even the band has ideas. Try another angle.', 'Ad break. Rethink it.'],
			nudge: ['{nickname}, the audience is waiting.', 'Our guest {nickname} has gone quiet.', 'Cue the band for {nickname}.'],
			photo_pass: ['Big applause for {nickname}!', 'That\'s going in the monologue, {nickname}.', 'The crowd loves it!'],
			photo_vote: ['Studio audience, it\'s your call!', 'Let\'s poll the audience.', 'Hands up: does it count?'],
			photo_fail: ['Cut! Take two, {nickname}.', 'The band plays you off. Try again!', 'Not quite. Back after the break.'],
			time_warning: ['{minutes} minutes until the credits roll.', 'We\'re out of time in {minutes}.', '{minutes} minutes left in the show.'],
			lead_change: ['{leader} is tonight\'s headliner!', 'New headliner: {leader}!', '{leader} steals the show.'],
			recap: ['That\'s our show! Everyone gets home safe.', 'Roll credits. What a night.', 'Goodnight, everybody!']
		}
	}
];

export function charactersFor(rating: Rating): Character[] {
	return characters.filter((c) => ratingAllowed(c.tier, rating));
}

export function getCharacter(id: string): Character {
	return characters.find((c) => c.id === id) ?? characters[0];
}

export function fillLine(template: string, vars: Record<string, string | number | undefined>): string {
	return template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

export function bankLine(characterId: string, event: HostEvent, vars: Record<string, string | number | undefined>, rand = Math.random): string {
	const lines = getCharacter(characterId).lines[event];
	return fillLine(lines[Math.floor(rand() * lines.length)], vars);
}
