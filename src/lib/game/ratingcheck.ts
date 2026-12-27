// Word-list rating check, shared by the server (AI text) and the shared prompt library.
import type { Rating } from './types';

/** Rules pass on generated text before it shows (the plan's rating re-check, simplified). */
export function failsRatingCheck(text: string, rating: Rating): boolean {
	const t = text.toLowerCase();
	const alcohol = /\b(beer|wine|vodka|whiskey|tequila|drunk|booze|cocktails?|bars?|tipsy|hungover|sober)\b/;
	const adult = /\b(sex|sexy|naked|nude|hookup|horny|date night|filthy|dirty|steamy|scandalous|seductive|sultry|smolder\w*|flirt\w*|lingerie|stripper|striptease|booty|raunchy|naughty|kinky|risqu[eé]|innuendo|pickup lines?|safe words?|walk of shame|bedroom eyes|make out|making out|one night stand)\b/;
	const swears = /\b(damn|hell|shit|fuck\w*|ass|bitch|crap)\b/;
	if ((rating === 'family' || rating === 'teen') && (alcohol.test(t) || adult.test(t) || swears.test(t))) return true;
	if (rating === '18plus' && alcohol.test(t)) return true;
	if (/\b(chug|drink faster|another round|take a shot)\b/.test(t)) return true;
	return false;
}
