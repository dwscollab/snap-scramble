// Single-device backend: games live in this browser (localStorage, plus
// IndexedDB for encrypted photos). Tabs on the same device stay in sync through
// BroadcastChannel. Simulated "demo players" let one phone try the whole flow.
import { hostContext, narrate } from '$lib/game/narrator';
import { communityPrompts, shareCandidates } from '$lib/game/community';
import { cleanNickname, makeCode, makeId, placeCheck, resolveAll, teamOf, toggleFavorite, withBlurTest } from '$lib/game/rules';
import { applyCrew, CrewError } from '$lib/game/crew';
import type { Game, GameSnapshot, Photo, Player, Prompt } from '$lib/game/types';
import type { MyGame } from './backend';
import { cryptoAvailable, decryptBlob, encryptBlob, newGameKey, sniffType } from '$lib/photo/crypto';
import { demoLocation } from '$lib/photo/location';
import { isLocked, openRoutePrompt } from '$lib/game/route';
import { batchLabel, openWave, waveLine } from '$lib/game/waves';
import { demoPhoto } from '$lib/photo/demo-photo';
import { kv } from '$lib/photo/idb';
import { ai } from './ai';
import type { Backend } from './backend';
import { geo } from './geo';

const mem = new Map<string, string>();
const store = {
	get(k: string): string | null {
		try {
			return localStorage.getItem(k) ?? mem.get(k) ?? null;
		} catch {
			return mem.get(k) ?? null;
		}
	},
	set(k: string, v: string) {
		mem.set(k, v);
		try {
			localStorage.setItem(k, v);
		} catch {
			/* quota or sandbox: memory copy still works for this session */
		}
	}
};

const photos = kv<Blob>('snap-scramble-photos', 'photos');
const urlCache = new Map<string, string>();
const listeners = new Map<string, Set<(s: GameSnapshot) => void>>();
let channel: BroadcastChannel | null = null;
try {
	channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('snap-scramble') : null;
} catch {
	channel = null;
}

const botNames = ['Pip (demo)', 'Juno (demo)', 'Taz (demo)', 'Moss (demo)'];

/** Demo shared library: kept on this phone. */
export function demoCommunity(): Prompt[] {
	try {
		return JSON.parse(store.get('snap:community') ?? '[]') as Prompt[];
	} catch {
		return [];
	}
}
function addToDemoCommunity(s: GameSnapshot) {
	const fresh = communityPrompts([{ occasion: s.game.occasion, rating: s.game.rating, prompts: s.game.prompts }]);
	const all = [...fresh, ...demoCommunity().filter((p) => !fresh.some((f) => f.id === p.id))].slice(0, 200);
	store.set('snap:community', JSON.stringify(all));
}

function read(gameId: string): GameSnapshot | null {
	const raw = store.get(`snap:game:${gameId}`);
	if (!raw) return null;
	try {
		return JSON.parse(raw) as GameSnapshot;
	} catch {
		return null;
	}
}

function emit(gameId: string, s: GameSnapshot) {
	listeners.get(gameId)?.forEach((cb) => cb(s));
}

function write(s: GameSnapshot) {
	store.set(`snap:game:${s.game.id}`, JSON.stringify(s));
	emit(s.game.id, s);
	try {
		channel?.postMessage({ gameId: s.game.id });
	} catch {
		/* ignore */
	}
}

if (channel) {
	channel.onmessage = (e) => {
		const id = (e.data as { gameId?: string })?.gameId;
		if (!id) return;
		const s = read(id);
		if (s) emit(id, s);
	};
}

// Serialize writes so concurrent updates (bots, judge, votes) don't clobber each other.
let queue: Promise<unknown> = Promise.resolve();
function mutate(gameId: string, fn: (s: GameSnapshot) => GameSnapshot | void): Promise<GameSnapshot> {
	const job = queue.then(async () => {
		const before = read(gameId);
		if (!before) throw new Error('Game not found on this device');
		const draft = structuredClone(before);
		const next = resolveAll(fn(draft) ?? draft);
		write(next);
		await narrateInto(before, next);
		return read(gameId)!;
	});
	queue = job.catch(() => undefined);
	return job;
}

async function narrateInto(before: GameSnapshot, after: GameSnapshot) {
	const events = narrate(before, after);
	if (!events.length) return;
	const lines = await Promise.all(
		events.map((e) => ai.line({ characterId: after.game.characterId, rating: after.game.rating, event: e.event, vars: e.vars }).then((text) => ({ e, text })))
	);
	const s = read(after.game.id);
	if (!s) return;
	for (const { e, text } of lines) s.lines.push({ id: makeId('l_'), at: Date.now(), event: e.event, text });
	s.lines = s.lines.slice(-60);
	write(s);
}

async function gameKey(gameId: string): Promise<string | null> {
	return store.get(`snap:key:${gameId}`);
}

async function putPhoto(gameId: string, key: string, blob: Blob) {
	const k = await gameKey(gameId);
	const stored = k && cryptoAvailable() ? await encryptBlob(blob, k) : blob;
	await photos.set(`${gameId}/${key}`, stored);
}

async function judgeAndStore(gameId: string, photoId: string, promptText: string, judgeImage: string, rating: Game['rating'], blurTest = false) {
	const judged = await ai.judge({ promptText, imageBase64: judgeImage, rating });
	const result = blurTest ? withBlurTest(judged) : judged;
	await mutate(gameId, (s) => {
		const p = s.photos.find((x) => x.id === photoId);
		if (p) p.judge = result;
	});
}

export function createMockBackend(): Backend {
	const deviceUser = (() => {
		let id = store.get('snap:device-user');
		if (!id) store.set('snap:device-user', (id = makeId('u_')));
		return id;
	})();

	const b: Backend = {
		kind: 'mock',
		async hostSession() {
			return { userId: deviceUser, email: null };
		},
		async signInWithEmail() {},
		async verifyEmailCode() {},
		async signOut() {},

		async createGame(settings, prompts, host) {
			const gameId = makeId('g_');
			let code = makeCode();
			while (store.get(`snap:code:${code}`)) code = makeCode();
			const playerId = makeId('p_');
			const now = Date.now();
			const game: Game = {
				...settings,
				id: gameId,
				code,
				hostId: deviceUser,
				status: 'lobby',
				prompts,
				createdAt: now,
				startedAt: null,
				endsAt: null,
				endedAt: null
			};
			const player: Player = { id: playerId, gameId, nickname: cleanNickname(host.nickname) || 'Host', preset: host.preset, isHost: true, joinedAt: now, consentAt: settings.afterDark ? now : null };
			if (cryptoAvailable()) store.set(`snap:key:${gameId}`, await newGameKey());
			store.set(`snap:code:${code}`, gameId);
			write({ game, players: [player], photos: [], votes: [], favorites: [], lines: [] });
			return { gameId, code, playerId };
		},

		async findByCode(code) {
			const id = store.get(`snap:code:${code.trim().toUpperCase()}`);
			const s = id ? read(id) : null;
			if (!s) return null;
			return {
				gameId: s.game.id,
				title: s.game.title,
				occasion: s.game.occasion,
				rating: s.game.rating,
				status: s.game.status,
				hostNickname: s.players.find((p) => p.isHost)?.nickname ?? 'Host'
			};
		},

		async joinGame(gameId, input) {
			const playerId = makeId('p_');
			await mutate(gameId, (s) => {
				if (s.game.status === 'ended') throw new Error('This game has ended');
				const adult = s.game.rating === '18plus' || s.game.rating === '21plus';
				if (adult && !input.consent) throw new Error('Adult games need each player\'s confirmation');
				let nickname = cleanNickname(input.nickname) || 'Player';
				if (s.players.some((p) => p.nickname.toLowerCase() === nickname.toLowerCase())) nickname = `${nickname} ${s.players.length + 1}`;
				s.players.push({ id: playerId, gameId, nickname, preset: input.preset, isHost: false, joinedAt: Date.now(), consentAt: adult ? Date.now() : null });
			});
			return { playerId };
		},

		async load(gameId) {
			return read(gameId);
		},

		subscribe(gameId, cb) {
			let set = listeners.get(gameId);
			if (!set) listeners.set(gameId, (set = new Set()));
			set.add(cb);
			const onStorage = (e: StorageEvent) => {
				if (e.key === `snap:game:${gameId}`) {
					const s = read(gameId);
					if (s) cb(s);
				}
			};
			addEventListener('storage', onStorage);
			return () => {
				set!.delete(cb);
				removeEventListener('storage', onStorage);
			};
		},

		async start(gameId) {
			await mutate(gameId, (s) => {
				if (s.game.status !== 'lobby') return;
				const now = Date.now();
				s.game.status = 'live';
				s.game.startedAt = now;
				s.game.endsAt = s.game.schedule ? s.game.schedule.endAt : s.game.timerMinutes ? now + s.game.timerMinutes * 60_000 : null;
			});
		},

		async end(gameId) {
			await mutate(gameId, (s) => {
				if (s.game.status === 'live' || s.game.status === 'lobby') s.game.status = 'favorites';
			});
		},

		async myGames() {
			// Demo: the games saved on this phone.
			const out: MyGame[] = [];
			try {
				for (let i = 0; i < localStorage.length; i++) {
					const k = localStorage.key(i)!;
					if (!k.startsWith('snap:game:')) continue;
					const g = (JSON.parse(localStorage.getItem(k)!) as GameSnapshot).game;
					out.push({ id: g.id, title: g.title, occasion: g.occasion, rating: g.rating, status: g.status, createdAt: g.createdAt, endedAt: g.endedAt ?? null, role: 'host' });
				}
			} catch {
				/* storage unavailable */
			}
			return { games: out.sort((a, b) => b.createdAt - a.createdAt), guest: false };
		},
		async startClaim() {},
		async finishClaim() {
			return null;
		},
		async finish(gameId) {
			await mutate(gameId, (s) => {
				s.game.status = 'ended';
				s.game.endedAt = Date.now();
				// Shared library (demo: on this phone): host prompts a player completed and that pass the checks.
				const ok = new Set(shareCandidates(s).map((p) => p.id));
				if (ok.size) s.game.prompts = s.game.prompts.map((p) => (ok.has(p.id) ? { ...p, shareable: true } : p));
				if (ok.size) addToDemoCommunity(s);
			});
		},

		async submitPhoto(gameId, input) {
			const s = read(gameId);
			if (!s) throw new Error('Game not found');
			if (s.game.status !== 'live') throw new Error('The game isn\'t running');
			const prompt = s.game.prompts.find((p) => p.id === input.promptId);
			if (!prompt) throw new Error('Unknown prompt');
			if (isLocked(prompt)) throw new Error('That prompt opens when you get close to it');
			const id = makeId('ph_');
			const key = `${id}.img`;
			const originalKey = `${id}.orig`;
			await Promise.all([putPhoto(gameId, key, input.image), putPhoto(gameId, originalKey, input.original)]);
			const placeName = input.location ? await geo.reverse(input.location.lat, input.location.lng) : null;
			const photo: Photo = {
				id,
				gameId,
				playerId: input.playerId,
				promptId: input.promptId,
				createdAt: Date.now(),
				key,
				originalKey,
				preset: input.preset,
				location: input.location,
				placeName,
				placeCheck: placeCheck(prompt.place, input.location),
				judge: null,
				challenged: false,
				hostRuling: null,
				status: 'judging'
			};
			const after = await mutate(gameId, (d) => {
				d.photos.push(photo);
			});
			// always judged, so nudity is caught even on photos taken too far away or put to a vote
			{
				void judgeAndStore(gameId, id, prompt.text, input.judgeImage, s.game.rating, !!input.blurTest);
			}
			return after.photos.find((p) => p.id === id)!;
		},

		async vote(gameId, photoId, playerId, approve) {
			await mutate(gameId, (s) => {
				s.votes = s.votes.filter((v) => !(v.photoId === photoId && v.playerId === playerId));
				s.votes.push({ photoId, playerId, approve });
			});
		},

		async challenge(gameId, photoId) {
			await mutate(gameId, (s) => {
				const p = s.photos.find((x) => x.id === photoId);
				if (p && s.game.hostPlays && p.status === 'pass' && !p.hostRuling) p.challenged = true;
			});
		},

		async hostRule(gameId, photoId, ruling) {
			await mutate(gameId, (s) => {
				const p = s.photos.find((x) => x.id === photoId);
				if (p) p.hostRuling = ruling;
			});
		},

		async unlockWave(gameId, wave, how) {
			const s = read(gameId);
			if (!s || s.game.status !== 'live') return;
			const res = openWave(s.game, wave, how);
			if (!res) return;
			const text = await ai.line({ characterId: s.game.characterId, rating: s.game.rating, event: 'prompt_drop', vars: { ...hostContext(s), prompt: waveLine(res.opened, batchLabel(s.game, wave) ?? undefined, !!s.game.drops) } });
			await mutate(gameId, (cur) => {
				const again = openWave(cur.game, wave, how);
				if (!again) return;
				cur.game.prompts = again.prompts;
				cur.lines.push({ id: makeId('l_'), at: Date.now(), event: 'prompt_drop', text });
			});
		},

		async removePhoto(gameId, photoId) {
			let keys: string[] = [];
			await mutate(gameId, (s) => {
				const p = s.photos.find((x) => x.id === photoId);
				if (!p) return;
				keys = [p.key, p.originalKey];
				s.photos = s.photos.filter((x) => x.id !== photoId);
				s.votes = s.votes.filter((v) => v.photoId !== photoId);
				s.favorites = s.favorites.filter((f) => f.photoId !== photoId);
			});
			await Promise.all(keys.map((k) => photos.del(`${gameId}/${k}`).catch(() => {})));
			for (const k of keys) urlCache.delete(`${gameId}/${k}`);
		},

		async crew(gameId, a, playerId) {
			await mutate(gameId, (s) => {
				const caller = s.players.find((p) => p.id === playerId);
				const isHost = !!caller?.isHost || s.game.hostId === deviceUser;
				const team = a.action === 'team_request' ? s.game.crew?.teams.find((t) => t.id === a.teamId) : undefined;
				try {
					// demo only: the lead's link carries "lead:<lead id>", with nothing to check it on one phone
					s.game.crew = applyCrew(s.game, s.players, { playerId: caller?.id ?? null, isHost }, a, { inviteOk: !!team && a.action === 'team_request' && a.invite === `lead:${team.leadId}` });
				} catch (e) {
					throw new Error(e instanceof CrewError ? e.message : 'That didn\'t work');
				}
			});
		},
		async teamLink(gameId, playerId) {
			const s = read(gameId);
			const team = s && playerId ? teamOf(s.game, playerId) : null;
			if (!team) throw new Error("You're not on a team");
			return { teamId: team.id, invite: team.leadId === playerId ? `lead:${team.leadId}` : null };
		},

		async toggleFavorite(gameId, playerId, photoId) {
			await mutate(gameId, (s) => {
				s.favorites = toggleFavorite(s.favorites, playerId, photoId);
			});
		},

		async setPreset(gameId, playerId, preset) {
			await mutate(gameId, (s) => {
				const p = s.players.find((x) => x.id === playerId);
				if (p) p.preset = preset;
			});
		},

		async timeWarning(gameId, minutes) {
			const s = read(gameId);
			if (!s) return;
			const text = await ai.line({ characterId: s.game.characterId, rating: s.game.rating, event: 'time_warning', vars: { ...hostContext(s), minutes } });
			const cur = read(gameId)!;
			cur.lines.push({ id: makeId('l_'), at: Date.now(), event: 'time_warning', text });
			write(cur);
		},

		async unlockPrompt(gameId, promptId, how) {
			const s = read(gameId);
			if (!s || s.game.status !== 'live') return;
			const res = openRoutePrompt(s.game, promptId, how);
			if (!res) return;
			const text = await ai.line({ characterId: s.game.characterId, rating: s.game.rating, event: 'prompt_drop', vars: { ...hostContext(s), prompt: res.opened.text, place: res.opened.place?.name } });
			await mutate(gameId, (cur) => {
				const again = openRoutePrompt(cur.game, promptId, how);
				if (!again) return;
				cur.game.prompts = again.prompts;
				cur.lines.push({ id: makeId('l_'), at: Date.now(), event: 'prompt_drop', text });
			});
		},

		async photoUrl(gameId, key) {
			const cacheKey = `${gameId}/${key}`;
			const hit = urlCache.get(cacheKey);
			if (hit) return hit;
			const blob = await photos.get(cacheKey);
			if (!blob) return '';
			const k = await gameKey(gameId);
			let plain = blob;
			if (k && cryptoAvailable() && blob.type === 'application/octet-stream') {
				const dec = await decryptBlob(blob, k);
				plain = new Blob([dec], { type: await sniffType(dec) });
			}
			const url = URL.createObjectURL(plain);
			urlCache.set(cacheKey, url);
			return url;
		},

		async addDemoPlayers(gameId, count) {
			await mutate(gameId, (s) => {
				const have = s.players.filter((p) => p.isBot).length;
				for (let i = 0; i < count && have + i < botNames.length; i++) {
					s.players.push({
						id: makeId('p_'),
						gameId,
						nickname: botNames[have + i],
						preset: (['golden', 'instant', 'vivid', 'instant_bw'] as const)[(have + i) % 4],
						isHost: false,
						isBot: true,
						joinedAt: Date.now(),
						consentAt: s.game.afterDark ? Date.now() : null
					});
				}
			});
		},

		async tickDemo(gameId) {
			const s = read(gameId);
			if (!s) return;
			const bots = s.players.filter((p) => p.isBot);
			if (!bots.length) return;
			// bots vote on anything waiting for them
			for (const p of s.photos.filter((x) => x.status === 'voting')) {
				for (const bot of bots) {
					if (bot.id === p.playerId || s.votes.some((v) => v.photoId === p.id && v.playerId === bot.id)) continue;
					if (Math.random() < 0.6) await b.vote(gameId, p.id, bot.id, Math.random() < 0.75);
				}
			}
			if (s.game.status === 'live' && Math.random() < 0.45) {
				const bot = bots[Math.floor(Math.random() * bots.length)];
				const done = new Set(s.photos.filter((p) => p.playerId === bot.id).map((p) => p.promptId));
				const open = s.game.prompts.filter((p) => !done.has(p.id) && !isLocked(p));
				if (open.length) {
					const prompt = open[Math.floor(Math.random() * Math.min(open.length, 4))];
					const seed = Math.floor(Math.random() * 1000);
					const { image, judge } = await demoPhoto(prompt.text, seed);
					let loc = demoLocation({ ...s.game });
					if (prompt.place && Math.random() < 0.8) loc = { ...loc, lat: prompt.place.lat + (Math.random() - 0.5) * 0.004, lng: prompt.place.lng + (Math.random() - 0.5) * 0.004 };
					await b.submitPhoto(gameId, { playerId: bot.id, promptId: prompt.id, image, original: image, judgeImage: judge, preset: bot.preset, location: loc });
				}
			}
			if (s.game.status === 'favorites') {
				for (const bot of bots) {
					if (s.favorites.some((f) => f.playerId === bot.id)) continue;
					const choices = s.photos.filter((p) => p.status === 'pass' && p.playerId !== bot.id);
					for (const p of choices.sort(() => Math.random() - 0.5).slice(0, 2)) await b.toggleFavorite(gameId, bot.id, p.id);
				}
			}
		}
	};
	return b;
}
