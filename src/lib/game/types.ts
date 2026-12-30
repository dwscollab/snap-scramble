// Shared shapes for every backend (mock and Supabase) and the server routes.

export type Rating = 'family' | 'teen' | '21plus' | '18plus';
export type Occasion = 'party' | 'road_trip' | 'night_out' | 'weekend' | 'solo';
export type PromptType = 'object' | 'place' | 'group' | 'creative' | 'find_fast';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type Judging = 'ai_votes' | 'votes' | 'ai_only';
export type PresetId = 'none' | 'golden' | 'evergreen' | 'vivid' | 'portrait' | 'instant' | 'instant_bw' | 'hard_bw';
export type Verdict = 'pass' | 'unsure' | 'fail';
export type PhotoStatus = 'judging' | 'pass' | 'fail' | 'voting' | 'host';
export type GameStatus = 'lobby' | 'live' | 'favorites' | 'ended';

/** What a place is like, from Google: its kinds, a short summary and a few traits. Used to write prompts that fit it. */
export interface PlaceVibe {
	/** Readable kinds, like "Cocktail bar" or "Sports bar". */
	kinds?: string[];
	summary?: string;
	/** Traits like "live music", "sports on TV", "cocktails", "$$$". */
	tags?: string[];
}

export interface Place {
	name: string;
	lat: number;
	lng: number;
	radiusKm: number;
	placeId?: string;
	/** What kind of place it is, from Google (for example "Bar" or "Brewpub"). */
	kind?: string;
	/** What it's like, from Google, for prompts that fit the place. */
	vibe?: PlaceVibe;
	/** A short address or neighborhood, for prompts about the street outside. */
	area?: string;
}

/** A town or landmark along the drive that route prompts are set at. */
export interface RouteSpot extends Place {
	kind: 'town' | 'landmark';
	/** How far along the route it is, in km from the start. */
	alongKm: number;
}

/** The drive for a road trip: start, optional stops, the road itself and spots along it. */
export interface TripRoute {
	start: Place;
	stops: Place[];
	/** The road as [lat, lng] points, thinned to a few hundred. */
	path: [number, number][];
	distanceKm: number;
	durationMin: number;
	spots: RouteSpot[];
	/** 'google' (Routes + Places), 'demo' (pretend drive) or 'straight' (no route service, a straight line). */
	source: 'google' | 'demo' | 'straight';
}

/** A prompt in the library or in a game's list. */
export interface Prompt {
	id: string;
	text: string;
	rating: Rating;
	occasions: Occasion[];
	type: PromptType;
	difficulty: Difficulty;
	/** 'anywhere', 'destination' (tied to the game's destination at setup) or a fixed place. */
	location: 'anywhere' | 'destination' | Place;
	lightningOk?: boolean;
	involvesPeople?: boolean;
	passengersOnly?: boolean;
	source: 'library' | 'ai' | 'host';
	pack: string;
	placeholder?: boolean;
	/** Pose dares: the stick-figure pose to copy (see content/poses). */
	pose?: string;
	/** Needs a partner, so it isn't offered on a solo outing. */
	duo?: boolean;
	/** Only offered at home parties and weekend games, never at a bar or on a solo outing. */
	privateOnly?: boolean;
}

/** A prompt inside a game, with its place resolved. */
export interface GamePrompt extends Omit<Prompt, 'location'> {
	place: Place | null;
	points: number;
	/** Route prompts: how far along the drive the place is. They stay locked until someone gets close. */
	alongKm?: number;
	/** When a route prompt opened, and how (someone got close, or the host opened it). */
	unlockedAt?: number | null;
	unlockedBy?: 'near' | 'host' | 'time' | null;
	/** All-night games: which wave the prompt drops in (0 is open from the start). */
	wave?: number;
	/** The last wave of an all-night game: double points. */
	lastCall?: boolean;
	/** Solo explorer: a sourced fact about the place, shown once you find it. */
	fact?: PlaceFact | null;
	/** Host-written prompts: checked when the game ends and cleared for the shared library. */
	shareable?: boolean;
	/** Mystery spot: a pin on the map with the place's name hidden until it's found. */
	mystery?: boolean;
}

export interface Character {
	id: string;
	name: string;
	tier: Rating;
	/** Short label shown in setup. */
	role: string;
	/** Who they are and what makes them funny, for the AI. */
	engine: string;
	/** How they sound, for the AI. */
	voice: string;
	vocabulary: string[];
	/** Lines in their voice that show the AI the energy (not reused word for word). */
	examples: string[];
	/** Occasions this host is the default for in family and teen games. */
	bestFor: Occasion[];
	/** Backup lines, three or more per event, so the game never waits on AI. */
	lines: Record<HostEvent, string[]>;
}

export type HostEvent =
	| 'game_start'
	| 'prompt_drop'
	| 'hint'
	| 'nudge'
	| 'photo_pass'
	| 'photo_vote'
	| 'photo_fail'
	| 'time_warning'
	| 'lead_change'
	| 'recap';

/** A sourced fact about a place, shown once you find it. Never written by AI. */
export interface PlaceFact {
	text: string;
	source: 'Google' | 'Wikipedia' | 'Demo';
	url?: string;
}

/** Solo explorer: a real place near you, found through Google Places. */
export interface SoloPlace {
	name: string;
	lat: number;
	lng: number;
	placeId?: string;
	/** Google's place type, like "Park" or "Museum". */
	kind?: string;
	/** What it's like, from Google, for prompts that fit the place. */
	vibe?: PlaceVibe;
	/** Straight-line distance from where you start, in km. */
	km: number;
	fact?: PlaceFact | null;
}

/** Solo explorer: where you start, how far you'll go and the places found there. */
export interface ExploreArea {
	center: Place;
	radiusKm: number;
	places: SoloPlace[];
}

export interface WeekendSchedule {
	/** When batches 2, 3, ... open (epoch ms), in order. */
	batchAt: number[];
	/** What each later batch is called, like "Saturday morning". */
	labels: string[];
	/** When the game ends (epoch ms). */
	endAt: number;
}

export interface GameSettings {
	title: string;
	occasion: Occasion;
	rating: Rating;
	packs: string[];
	promptCount: number;
	timerMinutes: number | null;
	hostPlays: boolean;
	judging: Judging;
	characterId: string;
	destination: Place | null;
	/** Road trips: the planned drive, for prompts along the way. */
	route?: TripRoute | null;
	/** Night out and party: an open-ended game with new prompts dropping in waves. */
	allNight?: boolean;
	/** Timed drops: a few prompts at a time, a new drop every so often; the first good photo in a drop earns a bonus. */
	drops?: { size: number; minutes: number } | null;
	/** Weekend apart: when each later batch opens and when the game ends (batch 1 opens at Start). */
	schedule?: WeekendSchedule | null;
	/** Solo explorer: the area and the real places to find. */
	explore?: ExploreArea | null;
	/** Extra real places to visit, like LGBTQ+ spots nearby for the Pride pack. */
	spots?: Place[] | null;
	afterDark: boolean;
	/** Players can start teams (each with a team lead) or ask to join one. */
	allowTeams?: boolean;
	/** How many are playing: two people head to head, a small group, or a big group. */
	players?: 'two' | 'small' | 'group';
	/** The host's own words on what's going on ("date night downtown"), for more personal prompts. */
	about?: string;
}

/** A team players started in a game. The team lead approves who joins. */
export interface Team {
	id: string;
	name: string;
	leadId: string;
	createdAt: number;
}

/** One player's role in a game, set by the host or a team lead. */
export interface MemberRole {
	/** The team they're on. */
	team?: string;
	/** A team they asked to join; the team lead hasn't answered yet. */
	pending?: string;
	/** The host made them a judge. */
	judge?: boolean;
	/** The host removed them; they can't come back. */
	bootedAt?: number;
}

/** Teams and roles in a game, kept with the game's settings. */
export interface Crew {
	teams: Team[];
	members: Record<string, MemberRole>;
}

export interface Game extends GameSettings {
	id: string;
	code: string;
	hostId: string;
	status: GameStatus;
	prompts: GamePrompt[];
	createdAt: number;
	startedAt: number | null;
	endsAt: number | null;
	endedAt: number | null;
	/** Teams, judges and removed players. */
	crew?: Crew;
}

export interface Player {
	id: string;
	gameId: string;
	nickname: string;
	preset: PresetId;
	isHost: boolean;
	isBot?: boolean;
	joinedAt: number;
	/** In adult games: the player's own 18+/21+ and photo-sharing statement. */
	consentAt?: number | null;
}

export interface PhotoLocation {
	lat: number;
	lng: number;
	accuracy: number | null;
	source: 'gps' | 'exif' | 'demo';
	at: number;
}

export interface Photo {
	id: string;
	gameId: string;
	playerId: string;
	promptId: string;
	createdAt: number;
	/** Storage keys: the preset version shown in the game, and the unfiltered original. */
	key: string;
	originalKey: string;
	preset: PresetId;
	location: PhotoLocation | null;
	placeName: string | null;
	/** 'in' / 'out' for place prompts, null for anywhere prompts or no location. */
	placeCheck: 'in' | 'out' | 'unknown' | null;
	/** The AI judge's call. `sensitive`: it saw nudity (or declined to look), so the host judges it and it's blurred or hidden. */
	judge: {
		verdict: Verdict;
		reason: string;
		sensitive?: boolean;
		/** Why it's blurred: the AI saw nudity, the AI declined to look, or the #blurtest caption. */
		sensitiveBy?: 'nudity' | 'declined' | 'test';
		/** With the test caption: what the AI judge itself said about nudity. */
		aiSensitive?: boolean;
	} | null;
	challenged: boolean;
	hostRuling: 'pass' | 'fail' | null;
	status: PhotoStatus;
}

export interface Vote {
	photoId: string;
	playerId: string;
	approve: boolean;
}

export interface Favorite {
	playerId: string;
	photoId: string;
}

export interface HostLine {
	id: string;
	at: number;
	event: HostEvent;
	text: string;
}

export interface GameSnapshot {
	game: Game;
	players: Player[];
	photos: Photo[];
	votes: Vote[];
	favorites: Favorite[];
	lines: HostLine[];
}

export interface ScoreRow {
	/** The player, or the team when the player is on one. */
	playerId: string;
	/** Set when the row is a team: its members' player ids. */
	members?: string[];
	nickname: string;
	base: number;
	firstBonus: number;
	favoriteVotes: number;
	favoritePoints: number;
	total: number;
	completed: number;
}
