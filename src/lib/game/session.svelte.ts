// Live view of one game on this phone: the snapshot, who "I" am, and derived
// views (scores, my vote queue, host queue). Subscribe in an effect; call stop() in cleanup.
import { backend, me, type Backend } from '$lib/services/backend';
import { hostQueue, scoreboard, voteQueue } from './rules';
import type { GameSnapshot, Photo } from './types';

export class GameSession {
	gameId: string;
	snapshot = $state.raw<GameSnapshot | null>(null);
	playerId = $state<string | null>(null);
	loading = $state(true);
	error = $state<string | null>(null);
	urls = $state<Record<string, string>>({});
	private be: Backend | null = null;
	private unsub: (() => void) | null = null;
	private pending = new Set<string>();

	constructor(gameId: string) {
		this.gameId = gameId;
	}

	game = $derived(this.snapshot?.game ?? null);
	player = $derived(this.snapshot?.players.find((p) => p.id === this.playerId) ?? null);
	isHost = $derived(!!this.player?.isHost);
	scores = $derived(this.snapshot ? scoreboard(this.snapshot) : []);
	myVotes = $derived(this.snapshot && this.playerId ? voteQueue(this.snapshot, this.playerId) : []);
	hostRulings = $derived(this.snapshot && this.isHost ? hostQueue(this.snapshot) : []);

	async start() {
		this.be = await backend();
		this.playerId = me.get(this.gameId);
		let s: GameSnapshot | null = null;
		try {
			s = await this.be.load(this.gameId);
		} catch (e) {
			this.error = e instanceof Error ? e.message : 'This game didn\'t load.';
			this.loading = false;
			return;
		}
		if (!s) {
			this.error = 'This game didn\'t load. Hosts: sign in again from the home screen. Players: open the game link again.';
			this.loading = false;
			return;
		}
		this.snapshot = s;
		this.loading = false;
		this.unsub = this.be.subscribe(this.gameId, (next) => (this.snapshot = next));
	}

	stop() {
		this.unsub?.();
		this.unsub = null;
	}

	async api(): Promise<Backend> {
		return this.be ?? (this.be = await backend());
	}

	/** Load (decrypt) a photo's image URL once and remember it. */
	url(photo: Photo, original = false): string {
		const key = original ? photo.originalKey : photo.key;
		const hit = this.urls[key];
		if (hit) return hit;
		if (!this.pending.has(key)) {
			this.pending.add(key);
			void this.api()
				.then((b) => b.photoUrl(this.gameId, key))
				.then((u) => {
					if (u) this.urls = { ...this.urls, [key]: u };
				})
				.finally(() => this.pending.delete(key));
		}
		return '';
	}

	nickname(playerId: string): string {
		return this.snapshot?.players.find((p) => p.id === playerId)?.nickname ?? 'Someone';
	}

	promptText(promptId: string): string {
		return this.snapshot?.game.prompts.find((p) => p.id === promptId)?.text ?? '';
	}
}
