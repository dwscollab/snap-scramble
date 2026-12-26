// The shared library: prompts hosts wrote, offered to every host once they've
// proven themselves. A host prompt is shared when its game has ended, someone's
// photo for it passed, and it cleared the checks for names, personal details and
// rating (marked `shareable` when the game finished). Pure; unit tested.
import { ratingAllowed } from './config';
import { personalDetailIssue } from './promptlist';
import { failsRatingCheck } from './ratingcheck';
import type { GamePrompt, GameSnapshot, Occasion, Prompt, Rating } from './types';

export const COMMUNITY_PACK = 'community';

/** Host prompts in a finished game that a player completed and that pass the local checks. */
export function shareCandidates(s: GameSnapshot): GamePrompt[] {
	const done = new Set(s.photos.filter((p) => p.status === 'pass').map((p) => p.promptId));
	return s.game.prompts.filter((p) => p.source === 'host' && done.has(p.id) && !personalDetailIssue(p.text) && !failsRatingCheck(p.text, p.rating) && !looksLikeAName(p.text));
}

/** A capitalized word mid-sentence that isn't a common word is often someone's name. */
export function looksLikeAName(text: string): boolean {
	const words = text.split(/\s+/).slice(1);
	const allowed = /^(I|I'm|I've|OK|TV|DJ|USA|US|UK|A|The)$/;
	return words.some((w) => /^[A-Z][a-z]{2,}/.test(w.replace(/^[("']/, '')) && !allowed.test(w));
}

/** Shared prompts from finished games, newest first, one per wording, as library prompts. */
export function communityPrompts(games: { occasion: Occasion; rating: Rating; prompts: GamePrompt[] }[], ceiling?: Rating): Prompt[] {
	const seen = new Set<string>();
	const out: Prompt[] = [];
	for (const g of games) {
		for (const p of g.prompts) {
			if (p.source !== 'host' || p.shareable !== true) continue;
			const key = p.text.trim().toLowerCase().replace(/\s+/g, ' ');
			if (seen.has(key)) continue;
			if (ceiling && !ratingAllowed(p.rating, ceiling)) continue;
			seen.add(key);
			out.push({
				id: `community-${hash(key).toString(36)}`,
				text: p.text.trim(),
				rating: p.rating,
				occasions: [g.occasion],
				type: p.type,
				difficulty: p.difficulty,
				location: 'anywhere',
				involvesPeople: p.involvesPeople,
				source: 'library',
				pack: COMMUNITY_PACK
			});
		}
	}
	return out;
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
