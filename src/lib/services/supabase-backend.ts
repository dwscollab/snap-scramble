// Real multi-phone backend: Supabase Auth (anonymous guests, email-code hosts),
// SvelteKit routes for every write (rules checked on the server), Realtime on the
// game's row for live updates, and photos encrypted on the phone then uploaded
// straight to Cloudflare R2 with short-lived links.
import { createBrowserClient } from '@supabase/ssr';
import { signInExpired } from '$lib/game/config';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GameSnapshot, Photo } from '$lib/game/types';
import { decryptBlob, encryptBlob, sniffType } from '$lib/photo/crypto';
import { makeId } from '$lib/game/rules';
import type { Backend, GameSummary, MyGame } from './backend';
import { publicEnv } from './env';

/** Gives up on a request after `ms`, so a weak signal can't leave a photo stuck on "Posting". */
const within = (ms: number) => (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(ms) : undefined);

/** Runs before each request: a phone waking from a long sleep refreshes its session here first, so the server
 * and the phone never both spend the same refresh token (Supabase then ends the session for both). */
let beforeRequest: () => Promise<unknown> = async () => {};
/** Puts this phone back in a game as the same player when its session was lost (set by the backend). */
let rejoinHook: ((gameId: string) => Promise<boolean>) | null = null;

async function api<T>(path: string, init?: RequestInit, retried = false): Promise<T> {
	await beforeRequest().catch(() => {});
	const res = await fetch(path, { ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } });
	if (!res.ok) {
		let msg = '';
		try {
			msg = ((await res.json()) as { message?: string }).message ?? '';
		} catch {
			/* not json */
		}
		// SvelteKit hides unexpected server errors as "Internal Error"; say something useful instead
		if (!msg || msg === 'Internal Error') msg = `Something went wrong on our end (error ${res.status}). Try again in a minute.`
		// the status lets the offline queue keep a photo through a server hiccup (5xx) and drop it on a real refusal (4xx)
		// a game request refused because the session was lost: get back in as the same player, then try once more
		const game = /^\/api\/games\/([^/?]+)\/(?!rejoin|join)/.exec(path)?.[1];
		if (!retried && game && (res.status === 401 || res.status === 403) && rejoinHook && (await rejoinHook(game))) return api<T>(path, init, true);
		throw Object.assign(new Error(msg), { status: res.status });
	}
	return (await res.json()) as T;
}

export function createSupabaseBackend(): Backend {
	const sb: SupabaseClient = createBrowserClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey);
	beforeRequest = () => sb.auth.getSession();
	rejoinHook = (gameId) => rejoin(gameId);
	const tokens = {
		get: (gameId: string) => {
			try {
				return localStorage.getItem(`snap:token:${gameId}`);
			} catch {
				return null;
			}
		},
		set: (gameId: string, token?: string) => {
			if (!token) return;
			try {
				localStorage.setItem(`snap:token:${gameId}`, token);
			} catch {
				/* private mode */
			}
		}
	};
	/** Session lost? Put this phone back in the game as the same player, using the token it got when it joined. */
	async function rejoin(gameId: string): Promise<boolean> {
		const token = tokens.get(gameId);
		if (!token) return false;
		try {
			await ensureGuest();
			await api(`/api/games/${gameId}/rejoin`, { method: 'POST', body: JSON.stringify({ token }) });
			return true;
		} catch {
			return false;
		}
	}
	const keys = new Map<string, Promise<string>>();
	const urls = new Map<string, string>();

	async function ensureGuest() {
		const { data } = await sb.auth.getUser();
		if (data.user) return data.user;
		const { data: anon, error } = await sb.auth.signInAnonymously();
		if (error) throw new Error('Could not start a guest session. Is anonymous sign-in on in Supabase?');
		return anon.user!;
	}

	function gameKey(gameId: string) {
		let k = keys.get(gameId);
		if (!k) {
			k = api<{ key: string }>(`/api/games/${gameId}/key`).then((r) => r.key);
			k.catch(() => keys.delete(gameId));
			keys.set(gameId, k);
		}
		return k;
	}

	const action = (gameId: string, body: object) => api<{ snapshot: GameSnapshot }>(`/api/games/${gameId}/action`, { method: 'POST', body: JSON.stringify(body) }).then(() => undefined);

	return {
		kind: 'supabase',
		async hostSession() {
			// Stays signed in on this phone (the session refreshes itself) until a month after signing in.
			const { data } = await sb.auth.getUser();
			if (signInExpired(data.user)) {
				await sb.auth.signOut({ scope: 'local' });
				return null;
			}
			if (!data.user || data.user.is_anonymous) return null;
			return { userId: data.user.id, email: data.user.email ?? null };
		},
		async signInWithEmail(email, returnTo) {
			// Supabase's default email has a link only; it lands on /auth/callback, which signs
			// in and returns here. A custom template can also show the 6-digit code.
			const back = returnTo ?? location.pathname + location.search;
			const emailRedirectTo = `${location.origin}/auth/callback?next=${encodeURIComponent(back)}`;
			const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo } });
			if (error) throw new Error(error.message);
		},
		async verifyEmailCode(email, code) {
			const { error } = await sb.auth.verifyOtp({ email, token: code, type: 'email' });
			if (error) throw new Error(error.message);
		},
		async signOut() {
			await sb.auth.signOut();
		},
		async myGames() {
			const { data } = await sb.auth.getUser();
			if (!data.user) return { games: [], guest: true };
			return api<{ games: MyGame[]; guest: boolean }>('/api/games/mine');
		},
		async startClaim() {
			const { token } = await api<{ token: string }>('/api/games/claim');
			try {
				localStorage.setItem('snap:claim', token);
			} catch {
				/* without storage the games stay with the guest account */
			}
		},
		async finishClaim() {
			let token: string | null = null;
			try {
				token = localStorage.getItem('snap:claim');
			} catch {
				return null;
			}
			if (!token) return null;
			const { data } = await sb.auth.getUser();
			if (!data.user || data.user.is_anonymous) return null;
			try {
				const { moved } = await api<{ moved: number }>('/api/games/claim', { method: 'POST', body: JSON.stringify({ token }) });
				return moved;
			} finally {
				localStorage.removeItem('snap:claim');
			}
		},
		async createGame(settings, prompts, host) {
			const res = await api<{ gameId: string; code: string; playerId: string; token?: string }>('/api/games', { method: 'POST', body: JSON.stringify({ settings, prompts, host }) });
			tokens.set(res.gameId, res.token);
			return res;
		},
		async findByCode(code) {
			await ensureGuest();
			return api<GameSummary | null>(`/api/games/find?code=${encodeURIComponent(code.trim().toUpperCase())}`);
		},
		async joinGame(gameId, input) {
			await ensureGuest();
			const res = await api<{ playerId: string; token?: string }>(`/api/games/${gameId}/join`, { method: 'POST', body: JSON.stringify(input) });
			tokens.set(gameId, res.token);
			return res;
		},
		async load(gameId) {
			try {
				return (await api<{ snapshot: GameSnapshot }>(`/api/games/${gameId}`)).snapshot;
			} catch (e) {
				// signed out or no longer a member on this account: try to get back in as the same player
				const status = (e as { status?: number }).status;
				if (status === 403 && /removed you/.test((e as Error).message)) throw e; // removed by the host: no way back in
				if ((status === 401 || status === 403) && (await rejoin(gameId))) {
					try {
						return (await api<{ snapshot: GameSnapshot }>(`/api/games/${gameId}`)).snapshot;
					} catch {
						return null;
					}
				}
				return null;
			}
		},
		subscribe(gameId, cb) {
			let alive = true;
			let timer: ReturnType<typeof setTimeout> | null = null;
			const refresh = () => {
				if (timer) clearTimeout(timer);
				timer = setTimeout(async () => {
					const s = await this.load(gameId);
					if (alive && s) cb(s);
				}, 150);
			};
			// One channel per game (free plan has a connection limit).
			const ch = sb
				.channel(`game:${gameId}`)
				.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` }, refresh)
				.subscribe();
			// Safety net if realtime drops (dead zones on the highway): poll gently.
			const poll = setInterval(refresh, 20000);
			const onVisible = () => document.visibilityState === 'visible' && refresh();
			document.addEventListener('visibilitychange', onVisible);
			return () => {
				alive = false;
				if (timer) clearTimeout(timer);
				clearInterval(poll);
				document.removeEventListener('visibilitychange', onVisible);
				void sb.removeChannel(ch);
			};
		},
		start: (id) => action(id, { action: 'start' }),
		end: (id) => action(id, { action: 'end' }),
		finish: (id) => action(id, { action: 'finish' }),
		async submitPhoto(gameId, input) {
			const id = makeId('').replace(/-/g, '').slice(0, 24);
			const key = `${id}.img`;
			const originalKey = `${id}.orig`;
			const k = await gameKey(gameId);
			const [img, orig] = await Promise.all([encryptBlob(input.image, k), encryptBlob(input.original, k)]);
			const { urls, targets } = await api<{ urls: string[]; targets?: { url: string; headers: Record<string, string> }[] }>(`/api/games/${gameId}/upload-url`, {
				method: 'POST',
				body: JSON.stringify({ keys: [key, originalKey] }),
				signal: within(20_000)
			});
			const put = targets ?? urls.map((url) => ({ url, headers: {} }));
			const send = (t: { url: string; headers: Record<string, string> }, body: Blob) =>
				fetch(t.url, { method: 'PUT', body, headers: { 'content-type': 'application/octet-stream', ...t.headers }, signal: within(90_000) }).then((r) => {
					if (!r.ok) throw Object.assign(new Error("The photo didn't upload. Check your signal and try again."), { status: r.status >= 500 ? r.status : 503 });
				});
			await Promise.all([send(put[0], img), send(put[1], orig)]);
			const { photo } = await api<{ photo: Photo }>(`/api/games/${gameId}/photos`, {
				method: 'POST',
				body: JSON.stringify({ promptId: input.promptId, key, originalKey, preset: input.preset, location: input.location, judgeImage: input.judgeImage, blurTest: !!input.blurTest }),
				signal: within(55_000)
			});
			return photo;
		},
		vote: (gameId, photoId, _playerId, approve) => action(gameId, { action: 'vote', photoId, approve }),
		challenge: (gameId, photoId) => action(gameId, { action: 'challenge', photoId }),
		hostRule: (gameId, photoId, ruling) => action(gameId, { action: 'rule', photoId, ruling }),
		removePhoto: (gameId, photoId) => action(gameId, { action: 'remove', photoId }),
		unlockWave: (gameId, wave, how) => action(gameId, { action: 'wave', wave, host: how === 'host' }),
		toggleFavorite: (gameId, _playerId, photoId) => action(gameId, { action: 'favorite', photoId }),
		crew: (gameId, a) => action(gameId, a),
		teamLink: (gameId) => api<{ teamId: string; invite: string | null }>(`/api/games/${gameId}/team-link`),
		setPreset: (gameId, _playerId, preset) => action(gameId, { action: 'preset', preset }),
		timeWarning: (gameId, minutes) => action(gameId, { action: 'time_warning', minutes }),
		unlockPrompt: (gameId, promptId, how) => action(gameId, how === 'host' ? { action: 'unlock', promptId, host: true } : { action: 'unlock', promptId, lat: how.near.lat, lng: how.near.lng }),
		async photoUrl(gameId, key) {
			const cacheKey = `${gameId}/${key}`;
			const hit = urls.get(cacheKey);
			if (hit) return hit;
			const [{ url }, k] = await Promise.all([api<{ url: string }>(`/api/games/${gameId}/photo-url?key=${encodeURIComponent(key)}`), gameKey(gameId)]);
			const res = await fetch(url);
			if (!res.ok) return '';
			const dec = await decryptBlob(await res.blob(), k);
			const objectUrl = URL.createObjectURL(new Blob([dec], { type: await sniffType(dec) }));
			urls.set(cacheKey, objectUrl);
			return objectUrl;
		}
	};
}
