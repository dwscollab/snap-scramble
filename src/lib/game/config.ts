// Tuning knobs (snap-scramble-game-design §9). Change numbers here, not in code.
import type { Difficulty, Occasion, Rating } from './types';

export const tuning = {
	points: { easy: 10, medium: 20, hard: 30 } as Record<Difficulty, number>,
	firstToCompleteBonus: 5,
	favoriteVotesPerPlayer: 3,
	favoritePoints: 10,
	/** Favorite points per player are capped at this share of the leader's score. */
	favoriteCapShare: 0.2,
	difficultyMix: { easy: 0.5, medium: 0.35, hard: 0.15 } as Record<Difficulty, number>,
	promptCounts: [8, 12, 16],
	timerChoices: [null, 30, 60, 90] as (number | null)[],
	/** Default radius for a destination (arena) place prompt. */
	destinationRadiusKm: 1.5,
	/** A GPS fix is used for a shot if it is this fresh. */
	gpsMaxAgeMs: 2 * 60 * 1000,
	/** AI judging budget before the photo goes to a vote instead. */
	judgeTimeoutMs: 12000,
	timeWarningsMin: [10, 1],
	/** Route prompts open when someone in the game is this close to the place (or this close along the road). */
	routeUnlockKm: 8,
	/** How close a photo must be to count for a route prompt. */
	townRadiusKm: 4,
	landmarkRadiusKm: 1.5,
	/** Spots picked along a route, and the share of the prompt list they may take. */
	routeSpotsMax: 6,
	routePromptShare: 0.34,
	/** Spots farther than this from the road are skipped (no detours). */
	routeMaxOffKm: 6,
	/** All-night games: prompts open at the start, then a new wave every so often; the last wave counts double. */
	allNight: { firstWave: 6, waveSize: 4, waveMinutes: 30, lastCallMultiplier: 2, promptCounts: [16, 24, 32] },
	/** Weekend apart: batches over Friday to Sunday; the last batch counts double. */
	weekend: { batches: 3, perBatch: [5, 6, 8], lastMultiplier: 2, saturdayHour: 9, sundayHour: 9, endHour: 21 },
	/** Solo explorer: how far you'll go (km), how many places, and how close a photo must be. */
	solo: { radiusChoices: [1.6, 3.2, 8], placeCounts: [6, 8, 10], placeRadiusKm: 0.4, parkRadiusKm: 0.8 },
	/** Signed-in hosts stay signed in on their phone this long, then sign in again. */
	signInDays: 30,
	/** Timed drops: prompts per drop, minutes between drops, and the bonus for the first good photo before the next drop. */
	drops: { sizes: [2, 3, 4], minutes: [10, 15, 20, 30], bonus: 10, lastMultiplier: 2 }
};

/**
 * Has an email sign-in passed its time limit? Counts from the last real sign-in
 * (Supabase's last_sign_in_at, which a background token refresh doesn't move).
 * Guests (anonymous) never expire this way.
 */
export function signInExpired(user: { is_anonymous?: boolean; last_sign_in_at?: string | null } | null, now = Date.now()): boolean {
	if (!user || user.is_anonymous || !user.last_sign_in_at) return false;
	return now - new Date(user.last_sign_in_at).getTime() > tuning.signInDays * 24 * 60 * 60 * 1000;
}

export const ratingOrder: Rating[] = ['family', 'teen', '21plus', '18plus'];

export const ratingLabels: Record<Rating, string> = {
	family: 'Family',
	teen: 'Teen and up',
	'21plus': '21+',
	'18plus': '18+'
};

/** Is content rated `item` allowed in a game rated `ceiling`? 18+ and 21+ are separate adult tiers. */
export function ratingAllowed(item: Rating, ceiling: Rating): boolean {
	if (item === ceiling) return true;
	if (item === 'family') return true;
	if (item === 'teen') return ceiling !== 'family';
	// 21+ and 18+ are separate adult tiers; each allows only itself plus family and teen.
	return false;
}

export interface OccasionInfo {
	id: Occasion;
	label: string;
	blurb: string;
	available: boolean;
	theme: string;
}

export const occasions: OccasionInfo[] = [
	{ id: 'road_trip', label: 'Road trip', blurb: 'Car classics, prompts at towns and landmarks along the drive, and a few where you are headed', available: true, theme: 'road' },
	{ id: 'party', label: 'Party or family day', blurb: 'Same list for everyone, optional timer', available: true, theme: 'party' },
	{ id: 'night_out', label: 'Night out', blurb: 'Fewer prompts, more talking. Adult packs need After Dark', available: true, theme: 'night' },
	{ id: 'weekend', label: 'Weekend apart', blurb: 'Friends in different cities, three batches over the weekend, one shared map', available: true, theme: 'party' },
	{ id: 'solo', label: 'Solo explorer', blurb: 'Real places near you, each with a short fact once you find it', available: true, theme: 'road' }
];
