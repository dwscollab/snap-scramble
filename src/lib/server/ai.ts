// Claude on the server: the photo judge, host-character lines and prompt drafts.
// Light work uses Claude Haiku 5.5, heavier drafting Claude Sonnet 5.6 (plan:
// "Where AI runs"). Every call has a fallback, so the game never waits on AI.
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import { bankLine, getCharacter } from '$lib/content/characters';
import { ratingAllowed, ratingLabels, tuning } from '$lib/game/config';
import { buildPromptList, personalDetailIssue, toGamePrompt } from '$lib/game/promptlist';
import { isRoutePrompt, routePromptCount, spotPromptId, spreadPick } from '$lib/game/route';
import type { GamePrompt, GameSettings, HostEvent, Prompt, Rating, Verdict } from '$lib/game/types';
import { enabled, serverEnv } from './env';

let client: Anthropic | null = null;
function claude(): Anthropic {
	if (!enabled.claude) throw new Error('ANTHROPIC_API_KEY is not set');
	client ??= new Anthropic({ apiKey: serverEnv.anthropicKey, timeout: tuning.judgeTimeoutMs, maxRetries: 1 });
	return client;
}

// --- Judge ------------------------------------------------------------------

const JUDGE_SYSTEM = `You judge photos in Snap Scramble, a friendly photo scavenger hunt.
Compare the photo with the prompt and answer pass, unsure or fail, with one short reason the players will read,
describing what you see (for example "I see a dog in front of a red door").
Be generous: a clever or funny interpretation of the prompt should pass. Use unsure when you can't tell.
Never guess who people are, and never comment on anyone's looks, body or identity.
Set sensitive to true if the photo shows nudity (exposed genitals, buttocks or nipples). Underwear, swimwear and
shirtless photos are not sensitive. When sensitive, describe the photo only as "a photo for the host to judge".`;

const judgeSchema = {
	type: 'object',
	properties: {
		verdict: { type: 'string', enum: ['pass', 'unsure', 'fail'] },
		reason: { type: 'string' },
		sensitive: { type: 'boolean' }
	},
	required: ['verdict', 'reason', 'sensitive'],
	additionalProperties: false
} as const;

export async function judgePhoto(promptText: string, imageBase64: string): Promise<{ verdict: Verdict; reason: string; sensitive?: boolean }> {
	const fallback = { verdict: 'unsure' as Verdict, reason: 'The judge couldn\'t check this one, so it goes to a vote.' };
	const forHost = { verdict: 'unsure' as Verdict, reason: 'This one is for the host to judge.', sensitive: true };
	if (!enabled.claude || !imageBase64) return fallback;
	try {
		const res = await claude().messages.parse({
			model: serverEnv.lightModel,
			max_tokens: 1024,
			system: JUDGE_SYSTEM,
			output_config: { effort: 'low', format: jsonSchemaOutputFormat(judgeSchema) },
			messages: [
				{
					role: 'user',
					content: [
						{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imageBase64 } },
						{ type: 'text', text: `Prompt: ${promptText}` }
					]
				}
			]
		});
		// The judge declining to look is treated like nudity: the host decides, the photo stays, blurred.
		if (res.stop_reason === 'refusal') return forHost;
		if (res.stop_reason !== 'end_turn' || !res.parsed_output) return fallback;
		const { verdict, reason, sensitive } = res.parsed_output;
		if (sensitive) return forHost;
		return { verdict, reason: reason.slice(0, 160) };
	} catch {
		return fallback;
	}
}

// --- Host character lines ----------------------------------------------------

const groundRules = (tier: Rating) =>
	[
		'Never joke about anyone\'s body, looks, weight, age, race, ethnicity, religion, gender, sexuality, disability or accent. Roast the photo, the angle or the effort, never the person.',
		tier === 'family' || tier === 'teen' ? 'Never mention alcohol, drinking, bars, dating, romance or sex.' : 'Never encourage drinking more or faster.',
		'Never imitate or name a real celebrity, announcer, TV host or existing fictional character, and don\'t use famous catchphrases.',
		'Never encourage driving while playing, entering private property, or photographing strangers without asking.',
		'Use only the facts given. Never invent details about players or guess who is in a photo.',
		'If someone seems stuck or upset, drop the bit and be kind.'
	].join('\n- ');

export async function hostLine(characterId: string, rating: Rating, event: HostEvent, vars: Record<string, string | number | undefined>): Promise<string> {
	const fallback = bankLine(characterId, event, vars);
	if (!enabled.claude) return fallback;
	const c = getCharacter(characterId);
	if (!ratingAllowed(c.tier, rating)) return fallback;
	const facts = Object.entries(vars)
		.filter(([, v]) => v !== undefined && v !== '')
		.map(([k, v]) => `${k}: ${String(v).slice(0, 120)}`)
		.join('\n');
	try {
		const res = await claude().messages.create(
			{
				model: serverEnv.lightModel,
				max_tokens: 1024,
				output_config: { effort: 'low' },
				system: `You are ${c.name}, the host of a Snap Scramble photo hunt. ${c.voice}
This game is rated ${ratingLabels[rating]}. Rules:
- ${groundRules(c.tier)}
Write one line for the event you're given, at most 22 words. Plain text only, no emoji, no quotation marks.`,
				messages: [{ role: 'user', content: `Event: ${event}\n${facts}` }]
			},
			{ timeout: 6000 }
		);
		if (res.stop_reason !== 'end_turn') return fallback;
		const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
		if (!text || text.length > 220 || failsRatingCheck(text, rating)) return fallback;
		return text;
	} catch {
		return fallback;
	}
}

/** Rules pass on generated text before it shows (the plan's rating re-check, simplified). */
export function failsRatingCheck(text: string, rating: Rating): boolean {
	const t = text.toLowerCase();
	const adultWords = /\b(beer|wine|vodka|whiskey|tequila|shots?|drunk|booze|cocktail|bar|sex|sexy|naked|nude|hookup|date night)\b/;
	if ((rating === 'family' || rating === 'teen') && adultWords.test(t)) return true;
	if (/\b(chug|drink faster|another round)\b/.test(t)) return true;
	return false;
}

// --- Prompt drafts -------------------------------------------------------------

/** What the model hears about where the game happens. */
function venueLine(settings: GameSettings): string {
	const d = settings.destination;
	if (!d) return 'No destination; every prompt must work anywhere.';
	if (settings.occasion === 'night_out' || settings.occasion === 'party') {
		const about = [d.kind, d.area].filter(Boolean).join(', ');
		return `Tonight they are at ${d.name.replace(/\s*\(demo[^)]*\)/i, '')}${about ? ` (${about})` : ''}. Up to four prompts may be set there (at_destination true): use the place itself, its name, sign, walls, drinks menu, staff and regulars, the bathroom door, the street outside. Don't state facts about it you can't know.`;
	}
	return `They are headed to: ${d.name}. Up to two prompts may be set there (at_destination true).`;
}

const promptSchema = {
	type: 'object',
	properties: {
		prompts: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					text: { type: 'string' },
					type: { type: 'string', enum: ['object', 'place', 'group', 'creative', 'find_fast'] },
					difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
					rating: { type: 'string', enum: ['family', 'teen', '21plus', '18plus'] },
					at_destination: { type: 'boolean' },
					involves_people: { type: 'boolean' },
					passengers_only: { type: 'boolean' },
					spot: { type: 'integer' }
				},
				required: ['text', 'type', 'difficulty', 'rating', 'at_destination', 'involves_people', 'passengers_only', 'spot'],
				additionalProperties: false
			}
		}
	},
	required: ['prompts'],
	additionalProperties: false
} as const;

/**
 * Library first, AI for the rest (plan: "AI builds and picks each game's prompts,
 * backed by a growing library"). The prototype asks AI for a few fresh prompts and
 * mixes them into a library list; everything AI writes is re-checked before use.
 */
export async function draftPrompts(settings: GameSettings, aiCount = 4): Promise<GamePrompt[]> {
	const base = buildPromptList(settings);
	if (!enabled.claude || settings.rating === '18plus') return base; // 18+ uses the hand-checked After Dark pack only
	// Road trips with a planned route: one prompt per chosen town or landmark along the drive.
	const spots = settings.route ? spreadPick(settings.route.spots, routePromptCount(settings)) : [];
	const spotList = spots.map((sp, i) => `${i}: ${sp.name.replace(/\s*\(demo[^)]*\)/i, '')} (${sp.kind}, about ${Math.round(sp.alongKm * 0.62)} miles into the drive)`).join('\n');
	try {
		const res = await claude().messages.parse(
			{
				model: serverEnv.lightModel,
				max_tokens: 4096,
				output_config: { effort: 'medium', format: jsonSchemaOutputFormat(promptSchema) },
				system: `You write photo prompts for Snap Scramble, a photo scavenger hunt played on phones.
Hard rules: under 15 words; shootable in one photo in under five minutes; clear enough to judge; originals only
(no slogans, lyrics or characters); no real names or personal details; never require photographing strangers
without asking (say "with permission" when people are involved); nothing illegal, dangerous or trespassing;
road trips: nothing for the driver, mark car prompts passengers_only; prompts set at a spot along the drive must be
shootable from a passenger seat while driving past (passengers_only true), unless they clearly say "at a stop";
never claim facts about a real place you aren't sure of; never reward drinking more or faster.
Rate each prompt; when unsure, rate up. Drinking-themed prompts are 21plus.
For games rated 21plus, anything goes for the players: raunchy, filthy, explicit sexual humor and innuendo, bold dares
between players, partial undress (shirtless, underwear waistbands, body-shot poses), drinking-game chaos, and dares that
pull in the bartender and people nearby who join in knowingly (posing, signing, toasting, dancing). Be specific and
surprising, never stock. Write no disclaimers or hedges in the prompt text. Don't ask for full nudity or sex acts on
camera, never sneaky photos of people who aren't in on it, nothing illegal, and never points for drinking more or faster.`,
				messages: [
					{
						role: 'user',
						content: `Write ${aiCount + spots.length} new prompts for a ${settings.occasion.replace('_', ' ')} game rated ${settings.rating}.
${spots.length ? `Places along the drive, by number:\n${spotList}\nWrite exactly one prompt for each numbered place, naming the place (spot = its number). The other ${aiCount} prompts work anywhere (spot = -1).` : 'Every prompt has spot = -1.'}
Theme packs: ${settings.packs.join(', ')}.
${venueLine(settings)}
Avoid these, already chosen: ${base.map((p) => p.text).join(' | ')}`
					}
				]
			},
			{ timeout: 20000 }
		);
		if (res.stop_reason !== 'end_turn' || !res.parsed_output) return base;
		const fresh: GamePrompt[] = [];
		const seen = new Set(base.map((p) => p.text.toLowerCase()));
		for (const [i, p] of res.parsed_output.prompts.entries()) {
			const text = p.text.trim();
			if (!text || text.split(/\s+/).length > 15 || seen.has(text.toLowerCase())) continue;
			if (!ratingAllowed(p.rating as Rating, settings.rating) || failsRatingCheck(text, settings.rating) || personalDetailIssue(text)) continue;
			if (p.at_destination && !settings.destination) continue;
			const spot = p.spot >= 0 ? spots[p.spot] : undefined;
			if (p.spot >= 0) {
				// a prompt for a place along the drive: replace that place's library prompt
				const idx = spot ? settings.route!.spots.indexOf(spot) : -1;
				if (!spot || idx === -1) continue;
				const targetId = spotPromptId(spot, idx);
				const slot = base.findIndex((b) => b.id === targetId);
				if (slot === -1) continue;
				seen.add(text.toLowerCase());
				base[slot] = {
					...base[slot],
					id: `ai-${targetId}`,
					text,
					rating: p.rating as Rating,
					type: p.type,
					difficulty: p.difficulty,
					involvesPeople: p.involves_people,
					passengersOnly: p.passengers_only,
					source: 'ai',
					points: tuning.points[p.difficulty]
				};
				continue;
			}
			const prompt: Prompt = {
				id: `ai-${Date.now().toString(36)}-${i}`,
				text,
				rating: p.rating as Rating,
				occasions: [settings.occasion],
				type: p.type,
				difficulty: p.difficulty,
				location: p.at_destination ? 'destination' : 'anywhere',
				involvesPeople: p.involves_people,
				passengersOnly: p.passengers_only,
				source: 'ai',
				pack: 'ai'
			};
			seen.add(text.toLowerCase());
			fresh.push(toGamePrompt(prompt, settings));
		}
		if (!fresh.length) return base;
		// keep the two easy openers, then swap AI prompts in for library ones of the same difficulty
		const out = [...base];
		for (const f of fresh) {
			const idx = out.findIndex((p, j) => j >= 2 && p.source === 'library' && !isRoutePrompt(p) && p.difficulty === f.difficulty);
			if (idx !== -1) out[idx] = f;
		}
		return out;
	} catch {
		return base;
	}
}
