// The game backend contract. `mock` keeps everything on this device (with
// simulated players for the demo); `supabase` is the real multi-phone backend.
import type { GamePrompt, GameSettings, GameSnapshot, Photo, PhotoLocation, PresetId } from '$lib/game/types';
import type { CrewAction } from '$lib/game/crew';
import { services } from './env';

export interface SubmitPhotoInput {
	playerId: string;
	promptId: string;
	image: Blob;
	original: Blob;
	judgeImage: string;
	preset: PresetId;
	location: PhotoLocation | null;
	/** The player typed the #blurtest caption: blur it as if the AI flagged it. */
	blurTest?: boolean;
}

/** A game this account hosted or played in, for Your games. */
export interface MyGame {
	id: string;
	title: string;
	occasion: string;
	rating: string;
	status: string;
	createdAt: number;
	endedAt: number | null;
	role: 'host' | 'player';
}

export interface GameSummary {
	gameId: string;
	title: string;
	occasion: GameSettings['occasion'];
	rating: GameSettings['rating'];
	status: GameSnapshot['game']['status'];
	hostNickname: string;
}

export interface Backend {
	kind: 'mock' | 'supabase';
	/** Host sign-in. Mock: always signed in on this device. */
	hostSession(): Promise<{ userId: string; email: string | null } | null>;
	/** Sends the sign-in email. Its link signs in and comes back to `returnTo` (this page by default). */
	signInWithEmail(email: string, returnTo?: string): Promise<void>;
	verifyEmailCode(email: string, code: string): Promise<void>;
	signOut(): Promise<void>;
	/** Every game this account hosted or played in; `guest` when it's a guest account. */
	myGames(): Promise<{ games: MyGame[]; guest: boolean }>;
	/** Guest: remember which guest account this is, before signing in with email. */
	startClaim(): Promise<void>;
	/** After signing in: move the guest's games from the last 30 days here. Returns how many moved, or null if nothing to do. */
	finishClaim(): Promise<number | null>;
	createGame(settings: GameSettings, prompts: GamePrompt[], host: { nickname: string; preset: PresetId }): Promise<{ gameId: string; code: string; playerId: string }>;
	findByCode(code: string): Promise<GameSummary | null>;
	joinGame(gameId: string, input: { nickname: string; preset: PresetId; consent: boolean }): Promise<{ playerId: string }>;
	load(gameId: string): Promise<GameSnapshot | null>;
	subscribe(gameId: string, cb: (s: GameSnapshot) => void): () => void;
	start(gameId: string): Promise<void>;
	/** Move to the favorites vote. */
	end(gameId: string): Promise<void>;
	/** Close favorites and show the recap. */
	finish(gameId: string): Promise<void>;
	submitPhoto(gameId: string, input: SubmitPhotoInput): Promise<Photo>;
	vote(gameId: string, photoId: string, playerId: string, approve: boolean): Promise<void>;
	challenge(gameId: string, photoId: string, playerId: string): Promise<void>;
	hostRule(gameId: string, photoId: string, ruling: 'pass' | 'fail'): Promise<void>;
	/** Host only: delete a photo for good (both versions, its votes and favorites). */
	removePhoto(gameId: string, photoId: string): Promise<void>;
	toggleFavorite(gameId: string, playerId: string, photoId: string): Promise<void>;
	setPreset(gameId: string, playerId: string, preset: PresetId): Promise<void>;
	timeWarning(gameId: string, minutes: number): Promise<void>;
	/**
	 * Open a route prompt: `near` with where this phone is (the server checks it's
	 * close enough), or `host` to open it by hand (GPS off, a detour).
	 */
	unlockPrompt(gameId: string, promptId: string, how: { near: { lat: number; lng: number } } | 'host'): Promise<void>;
	/** All-night games: drop the next wave, once it's due ('time') or any time (host). */
	unlockWave(gameId: string, wave: number, how: 'time' | 'host'): Promise<void>;
	photoUrl(gameId: string, key: string): Promise<string>;
	/** Teams, judges and removing players (see game/crew.ts). `playerId`: who's asking on this phone. */
	crew(gameId: string, action: CrewAction, playerId: string | null): Promise<void>;
	/** The share link details for my team: the lead's link has an invite that skips approval. */
	teamLink(gameId: string, playerId: string | null): Promise<{ teamId: string; invite: string | null }>;
	/** Mock only: add simulated players so one phone can try the whole flow. */
	addDemoPlayers?(gameId: string, count: number): Promise<void>;
	/** Mock only: let simulated players take a turn (called on a timer by the host's phone). */
	tickDemo?(gameId: string): Promise<void>;
}

let instance: Promise<Backend> | null = null;

export function backend(): Promise<Backend> {
	if (!instance) {
		instance =
			services.backend === 'supabase'
				? import('./supabase-backend').then((m) => m.createSupabaseBackend())
				: import('./mock-backend').then((m) => m.createMockBackend());
	}
	return instance;
}

/** Which player this device is in a game. */
export const me = {
	get(gameId: string): string | null {
		try {
			return localStorage.getItem(`snap:me:${gameId}`);
		} catch {
			return memoryMe.get(gameId) ?? null;
		}
	},
	set(gameId: string, playerId: string) {
		memoryMe.set(gameId, playerId);
		try {
			localStorage.setItem(`snap:me:${gameId}`, playerId);
		} catch {
			/* sandboxed or private mode */
		}
	}
};
const memoryMe = new Map<string, string>();
