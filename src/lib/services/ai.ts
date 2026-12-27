// AI adapter. Mock: canned character lines, a demo judge that can't see photos,
// and library prompt lists. Server: SvelteKit routes that call Claude, each with
// the same fallback so a game never waits on AI.
import { bankLine } from '$lib/content/characters';
import { ratingAllowed, tuning } from '$lib/game/config';
import { buildPromptList } from '$lib/game/promptlist';
import type { GamePrompt, GameSettings, HostEvent, Prompt, Rating, Verdict } from '$lib/game/types';
import { services } from './env';

export interface JudgeInput {
	promptText: string;
	imageBase64: string;
	rating: Rating;
}
export interface JudgeResult {
	verdict: Verdict;
	reason: string;
	sensitive?: boolean;
}
export interface LineInput {
	characterId: string;
	rating: Rating;
	event: HostEvent;
	vars: Record<string, string | number | undefined>;
}

async function post<T>(url: string, body: unknown, timeoutMs: number): Promise<T> {
	const ctrl = new AbortController();
	const t = setTimeout(() => ctrl.abort(), timeoutMs);
	try {
		const res = await fetch(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
			signal: ctrl.signal
		});
		if (!res.ok) throw new Error(`${url} ${res.status}`);
		return (await res.json()) as T;
	} finally {
		clearTimeout(t);
	}
}

export function mockJudge(input: Pick<JudgeInput, 'promptText'>, rand = Math.random): JudgeResult {
	const r = rand();
	if (r < 0.7) return { verdict: 'pass', reason: `Demo judge: counting this as "${input.promptText}".` };
	if (r < 0.95) return { verdict: 'unsure', reason: 'Demo judge can\'t tell from here. Over to a vote.' };
	return { verdict: 'fail', reason: 'Demo judge doesn\'t see it. Anyone can challenge with a vote.' };
}

export const ai = {
	async judge(input: JudgeInput): Promise<JudgeResult> {
		if (services.ai === 'mock') {
			await new Promise((r) => setTimeout(r, 900 + Math.random() * 900));
			return mockJudge(input);
		}
		try {
			return await post<JudgeResult>('/api/ai/judge', input, tuning.judgeTimeoutMs);
		} catch {
			// "judge later": send it to a vote
			return { verdict: 'unsure', reason: 'The judge is busy, so this one goes to a vote.' };
		}
	},

	async line(input: LineInput): Promise<string> {
		const fallback = bankLine(input.characterId, input.event, input.vars);
		if (services.ai === 'mock') return fallback;
		try {
			const res = await post<{ text: string }>('/api/ai/line', input, 6000);
			return res.text?.trim() || fallback;
		} catch {
			return fallback;
		}
	},

	/** The shared library: prompts other hosts wrote that passed review. */
	async communityPrompts(rating: Rating): Promise<Prompt[]> {
		if (services.backend === 'mock') {
			const { demoCommunity } = await import('./mock-backend');
			return demoCommunity().filter((p) => ratingAllowed(p.rating, rating));
		}
		try {
			const res = await fetch(`/api/prompts/community?rating=${rating}`);
			if (!res.ok) return [];
			return ((await res.json()) as { prompts: Prompt[] }).prompts;
		} catch {
			return [];
		}
	},

	/** A full list written by AI, plus spare AI prompts for swaps. `source` says what really happened. */
	async draftPrompts(settings: GameSettings, avoid: string[] = []): Promise<{ prompts: GamePrompt[]; spares: GamePrompt[]; source: 'library' | 'ai'; reason?: string }> {
		const library = buildPromptList(settings);
		if (services.ai === 'mock') return { prompts: library, spares: [], source: 'library' };
		try {
			const res = await post<{ prompts: GamePrompt[]; spares?: GamePrompt[]; source?: 'library' | 'ai'; reason?: string }>('/api/ai/prompts', { settings, avoid }, 59000);
			if (Array.isArray(res.prompts) && res.prompts.length) return { prompts: res.prompts, spares: res.spares ?? [], source: res.source === 'ai' ? 'ai' : 'library', reason: res.reason };
		} catch (err) {
			const msg = err instanceof Error ? err.message : '';
			return { prompts: library, spares: [], source: 'library', reason: /abort/i.test(msg) ? 'slow' : /\b(401|403)\b/.test(msg) ? 'signin' : /\b50\d\b/.test(msg) ? 'server' : 'network' };
		}
		return { prompts: library, spares: [], source: 'library', reason: 'empty' };
	}
};
