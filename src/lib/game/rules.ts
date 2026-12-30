// Pure game rules shared by the mock backend and the server. No I/O here.
import { tuning } from './config';
import { dropBonusEnds } from './waves';
import type {
	Favorite,
	Game,
	GamePrompt,
	GameSnapshot,
	Photo,
	PhotoLocation,
	PhotoStatus,
	Place,
	Player,
	ScoreRow,
	Crew,
	MemberRole,
	Team,
	Verdict,
	Vote
} from './types';

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
	const R = 6371;
	const toRad = (d: number) => (d * Math.PI) / 180;
	const dLat = toRad(b.lat - a.lat);
	const dLng = toRad(b.lng - a.lng);
	const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
	return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** For place prompts: is the photo inside the place's area? */
export function placeCheck(place: Place | null, loc: PhotoLocation | null): Photo['placeCheck'] {
	if (!place) return null;
	if (!loc) return 'unknown';
	return distanceKm(place, loc) <= place.radiusKm ? 'in' : 'out';
}

/** Players who may vote on a photo: everyone but the photo's owner (prototype: each player is a team). */
/**
 * How photos are judged in practice. When the host isn't playing, only the host and
 * the AI judge: players never vote, so "Group votes" becomes "AI, then the host".
 */
export const judgingFor = (game: Pick<Game, 'judging' | 'hostPlays' | 'crew'>): Game['judging'] =>
	!game.hostPlays && game.judging === 'votes' && !Object.values(game.crew?.members ?? {}).some((r) => r.judge && !r.bootedAt) ? 'ai_votes' : game.judging;

export function eligibleVoters(photo: Photo, players: Player[], game: Game): Player[] {
	// Judges the host named vote instead of everyone; nobody judges their own side's photo.
	const judges = judgesOf(game, players);
	if (judges.length) return judges.filter((p) => !sameSide(game, p.id, photo.playerId));
	if (!game.hostPlays) return []; // the host and the AI judge; players don't vote
	return players.filter((p) => {
		if (isBooted(game, p.id) || sameSide(game, p.id, photo.playerId)) return false;
		if (p.id === photo.playerId) return false;
		if (p.isHost && !game.hostPlays) return false; // a non-playing host rules instead
		return true;
	});
}

/**
 * Where a photo stands after the judge, a challenge, votes or a host ruling.
 * Rules (plan, Scoring): pass counts at once; unsure, fail or challenged go to a vote
 * (or to the host when the host isn't playing). Majority wins; a tie goes to the player.
 */
export function resolvePhoto(photo: Photo, votes: Vote[], players: Player[], game: Game): PhotoStatus {
	if (photo.hostRuling) return photo.hostRuling;
	// Nudity (or a judge that wouldn't look): the host decides, and the photo stays in
	// the game, blurred. A playing host can't rule on their own photo, so the group votes.
	if (photo.judge?.sensitive) {
		const host = players.find((p) => p.isHost);
		if (!(game.hostPlays && host && host.id === photo.playerId)) return 'host';
	}
	if (photo.placeCheck === 'out') return 'fail';
	const judging = judgingFor(game);
	if (judging !== 'votes' && !photo.judge && !photo.challenged) return 'judging';

	const verdict: Verdict | null = photo.judge?.verdict ?? null;
	let needsReview: boolean;
	if (judging === 'votes') needsReview = true;
	else needsReview = photo.challenged || verdict !== 'pass';

	if (!needsReview) return 'pass';
	if (judging === 'ai_only' && !photo.challenged) {
		if (verdict === 'fail') return 'fail';
		// unsure in AI-only: the host settles it
		return 'host';
	}
	const named = judgesOf(game, players).length > 0;
	if (!game.hostPlays && !named) return 'host';

	const voters = eligibleVoters(photo, players, game);
	if (voters.length === 0) return named ? 'host' : 'pass'; // nobody can vote: the host decides, or be generous
	const mine = votes.filter((v) => v.photoId === photo.id && voters.some((p) => p.id === v.playerId));
	const yes = mine.filter((v) => v.approve).length;
	const no = mine.length - yes;
	const half = voters.length / 2;
	if (yes > half) return 'pass';
	if (no > half) return 'fail';
	if (mine.length === voters.length) return 'pass'; // tie goes to the player
	return 'voting';
}

export function resolveAll(s: GameSnapshot): GameSnapshot {
	return { ...s, photos: s.photos.map((p) => ({ ...p, status: resolvePhoto(p, s.votes, s.players, s.game) })) };
}

/** Photos this player should vote on right now. */
export function voteQueue(s: GameSnapshot, playerId: string): Photo[] {
	return s.photos.filter(
		(p) =>
			p.status === 'voting' &&
			p.playerId !== playerId &&
			eligibleVoters(p, s.players, s.game).some((v) => v.id === playerId) &&
			!s.votes.some((v) => v.photoId === p.id && v.playerId === playerId)
	);
}

/** Photos waiting for the host's ruling. */
export type PhotoView = 'show' | 'blur' | 'checking' | 'hidden';
const adultGame = (g: Pick<Game, 'rating'>) => g.rating === '21plus' || g.rating === '18plus';
/** How long a photo can wait for the judge before it's treated as possibly sensitive. */
export const JUDGE_WAIT_MS = 3 * 60_000;

/**
 * How a photo shows to a viewer.
 * - Not judged yet: covered ("checking") so a sensitive photo never flashes before the
 *   judge answers. In family and teen games other players don't see it until it's judged.
 *   If the judge never answers, it's blurred behind tap-to-show.
 * - Sensitive: blurred behind tap-to-show for everyone who can see it, the owner included.
 *   In family and teen games it's hidden from other players until the host keeps it.
 */
export function photoView(photo: Photo, game: Pick<Game, 'rating'>, viewerId: string | null, viewerIsHost: boolean, now = Date.now()): PhotoView {
	const own = !!viewerId && photo.playerId === viewerId;
	const canSee = own || viewerIsHost || adultGame(game);
	if (!photo.judge) {
		if (now - photo.createdAt > JUDGE_WAIT_MS) return canSee || photo.hostRuling ? 'blur' : 'hidden';
		return canSee ? 'checking' : 'hidden';
	}
	if (!photo.judge.sensitive) return 'show';
	if (canSee || photo.hostRuling) return 'blur';
	return 'hidden';
}

/** Props for a print: covered while judging or when sensitive. */
export const veilFor = (v: PhotoView) => ({ sensitive: v === 'blur' || v === 'checking', checking: v === 'checking' });

/** Never send a sensitive photo to another AI step (remix, gallery effects) or a shareable export. */
export const aiShareable = (photo: Photo) => !photo.judge?.sensitive;

export function hostQueue(s: GameSnapshot): Photo[] {
	return s.photos.filter((p) => p.status === 'host');
}

/** The photo that counts for a player and prompt (their latest passing one, else latest). */
export function photoFor(s: GameSnapshot, playerId: string, promptId: string): Photo | undefined {
	const mine = s.photos.filter((p) => p.playerId === playerId && p.promptId === promptId).sort((a, b) => b.createdAt - a.createdAt);
	return mine.find((p) => p.status === 'pass') ?? mine[0];
}

export function scoreboard(s: GameSnapshot): ScoreRow[] {
	const promptById = new Map<string, GamePrompt>(s.game.prompts.map((p) => [p.id, p]));
	// who scores: a team when the player is on one, else the player
	const sideOf = (playerId: string) => teamOf(s.game, playerId)?.id ?? playerId;
	const counted = new Map<string, Photo>(); // `${side}:${prompt}` -> earliest passing photo
	for (const p of [...s.photos].sort((a, b) => a.createdAt - b.createdAt)) {
		if (p.status !== 'pass' || isBooted(s.game, p.playerId)) continue;
		const k = `${sideOf(p.playerId)}:${p.promptId}`;
		if (!counted.has(k)) counted.set(k, p);
	}
	// first-to-complete: earliest passing photo per prompt
	const firstByPrompt = new Map<string, Photo>();
	for (const p of counted.values()) {
		const cur = firstByPrompt.get(p.promptId);
		if (!cur || p.createdAt < cur.createdAt) firstByPrompt.set(p.promptId, p);
	}
	const players = s.players.filter((p) => (!p.isHost || s.game.hostPlays) && !isBooted(s.game, p.id));
	const sides = new Map<string, { name: string; members: string[]; team: boolean }>();
	for (const pl of players) {
		const t = teamOf(s.game, pl.id);
		const key = t?.id ?? pl.id;
		const cur = sides.get(key) ?? { name: t?.name ?? pl.nickname, members: [], team: !!t };
		cur.members.push(pl.id);
		sides.set(key, cur);
	}
	const rows: ScoreRow[] = [...sides].map(([key, side]) => {
		let base = 0;
		let firstBonus = 0;
		let completed = 0;
		for (const p of counted.values()) {
			if (sideOf(p.playerId) !== key) continue;
			const prompt = promptById.get(p.promptId);
			if (!prompt) continue;
			base += prompt.points;
			completed++;
			if (firstByPrompt.get(p.promptId)?.id === p.id) {
				// timed drops: the first good photo earns the bigger drop bonus, if it came before the next drop
				const ends = dropBonusEnds(s.game, prompt);
				firstBonus += ends === null ? tuning.firstToCompleteBonus : p.createdAt <= ends ? tuning.drops.bonus : 0;
			}
		}
		const favoriteVotes = s.favorites.filter((f) => {
			const owner = s.photos.find((p) => p.id === f.photoId)?.playerId;
			return !!owner && side.members.includes(owner);
		}).length;
		return { playerId: key, nickname: side.name, members: side.team ? side.members : undefined, base, firstBonus, favoriteVotes, favoritePoints: 0, total: base + firstBonus, completed };
	});
	const leader = Math.max(0, ...rows.map((r) => r.total));
	const cap = Math.max(tuning.favoritePoints, Math.round(leader * tuning.favoriteCapShare));
	for (const r of rows) {
		r.favoritePoints = Math.min(cap, r.favoriteVotes * tuning.favoritePoints);
		r.total += r.favoritePoints;
	}
	return rows.sort((a, b) => b.total - a.total || b.completed - a.completed || a.nickname.localeCompare(b.nickname));
}

/** Can this player favorite this photo? Not their own, max N per player. */
export function canFavorite(s: GameSnapshot, playerId: string, photoId: string): boolean {
	const photo = s.photos.find((p) => p.id === photoId);
	if (!photo || sameSide(s.game, photo.playerId, playerId) || photo.status !== 'pass') return false;
	const mine = s.favorites.filter((f) => f.playerId === playerId);
	if (mine.some((f) => f.photoId === photoId)) return true; // toggling off
	return mine.length < tuning.favoriteVotesPerPlayer;
}

export function toggleFavorite(favorites: Favorite[], playerId: string, photoId: string): Favorite[] {
	const has = favorites.some((f) => f.playerId === playerId && f.photoId === photoId);
	return has ? favorites.filter((f) => !(f.playerId === playerId && f.photoId === photoId)) : [...favorites, { playerId, photoId }];
}

/** Join codes avoid look-alike letters. */
export function makeCode(rand: () => number = Math.random): string {
	const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
	let s = '';
	for (let i = 0; i < 5; i++) s += alphabet[Math.floor(rand() * alphabet.length)];
	return s;
}

export function makeId(prefix = ''): string {
	const c = globalThis.crypto;
	if (c?.randomUUID) return prefix + c.randomUUID();
	return prefix + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function cleanNickname(raw: string): string {
	return raw.replace(/\s+/g, ' ').trim().slice(0, 20);
}

export function timeLeftMs(game: Game, now = Date.now()): number | null {
	if (!game.endsAt) return null;
	return Math.max(0, game.endsAt - now);
}

// --- Blur test: type this as a photo's caption to blur it as if the AI flagged it ---
export const BLUR_TEST = '#blurtest';
export const isBlurTest = (caption?: string | null) => (caption ?? '').trim().toLowerCase() === BLUR_TEST;

/** Apply the test caption to the judge's answer: blurred for the host to judge, keeping the AI's own call. */
export function withBlurTest(judge: NonNullable<Photo['judge']>): NonNullable<Photo['judge']> {
	return { verdict: 'unsure', reason: 'Blur test: this one is for the host to judge.', sensitive: true, sensitiveBy: 'test', aiSensitive: !!judge.sensitive };
}

/** For the host: why a photo is blurred. */
export function blurReason(photo: Photo): string | null {
	const j = photo.judge;
	if (!j?.sensitive) return null;
	if (j.sensitiveBy === 'test') return `Blurred by the ${BLUR_TEST} caption. The AI judge's own call: ${j.aiSensitive ? 'it saw nudity' : 'no nudity'}.`;
	if (j.sensitiveBy === 'declined') return 'Blurred because the AI judge declined to look at it.';
	return 'Blurred because the AI judge saw nudity.';
}

// --- Teams, judges and removed players -----------------------------------------
export const emptyCrew = (): Crew => ({ teams: [], members: {} });
export const roleOf = (game: Pick<Game, 'crew'>, playerId: string): MemberRole => game.crew?.members[playerId] ?? {};
export const isBooted = (game: Pick<Game, 'crew'>, playerId: string) => !!roleOf(game, playerId).bootedAt;
export const isJudge = (game: Pick<Game, 'crew'>, playerId: string) => !!roleOf(game, playerId).judge && !isBooted(game, playerId);
/** The team a player is on (not one they only asked to join). */
export function teamOf(game: Pick<Game, 'crew'>, playerId: string): Team | null {
	const id = roleOf(game, playerId).team;
	return (id && game.crew?.teams.find((t) => t.id === id)) || null;
}
export const teamMembers = (game: Pick<Game, 'crew'>, teamId: string): string[] =>
	Object.entries(game.crew?.members ?? {})
		.filter(([, r]) => r.team === teamId && !r.bootedAt)
		.map(([id]) => id);
export const pendingFor = (game: Pick<Game, 'crew'>, teamId: string): string[] =>
	Object.entries(game.crew?.members ?? {})
		.filter(([, r]) => r.pending === teamId && !r.bootedAt)
		.map(([id]) => id);
/** Same team (a player is always on their own side). */
export function sameSide(game: Pick<Game, 'crew'>, a: string, b: string): boolean {
	if (a === b) return true;
	const ta = roleOf(game, a).team;
	return !!ta && ta === roleOf(game, b).team;
}
export const judgesOf = (game: Pick<Game, 'crew'>, players: Player[]): Player[] => players.filter((p) => isJudge(game, p.id));
export const cleanTeamName = (s: string) => s.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
