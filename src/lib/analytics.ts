// Vercel Web Analytics: cookieless page views, plus four game events.
// Nothing personal leaves the phone: game ids and join codes are blanked out of
// every address, query strings and #hash flags are dropped, and events carry
// only the occasion and rating tier from a fixed list. Off in the demo build,
// in local mock mode and in development.
import { dev } from '$app/environment';
import { injectAnalytics, track, type BeforeSendEvent } from '@vercel/analytics/sveltekit';
import type { Occasion, Rating } from '$lib/game/types';
import { demoBuild, isMock } from '$lib/services/env';

const on = () => !dev && !demoBuild && !isMock;

/** Replace ids in an address with placeholders and drop the query and hash. */
export function redactUrl(href: string): string {
	let u: URL;
	try {
		u = new URL(href);
	} catch {
		return '/';
	}
	const path = u.pathname
		.replace(/^\/game\/[^/]+/, '/game/[id]')
		.replace(/^\/join\/[^/]+/, '/join/[code]')
		.replace(/^\/api\/.*/, '/api');
	return `${u.origin}${path}`;
}

export function startAnalytics(): void {
	if (!on()) return;
	injectAnalytics({
		mode: 'production',
		beforeSend: (event: BeforeSendEvent) => ({ ...event, url: redactUrl(event.url) })
	});
}

const OCCASIONS: Occasion[] = ['party', 'road_trip', 'night_out', 'weekend', 'solo'];
const RATINGS: Rating[] = ['family', 'teen', '21plus', '18plus'];
type GameEvent = 'game_created' | 'player_joined' | 'photo_posted' | 'game_finished';

/** Only known occasion and rating values ever go out; anything else is left off. */
export function eventProps(game?: { occasion?: string; rating?: string } | null): Record<string, string> {
	const props: Record<string, string> = {};
	if (game?.occasion && (OCCASIONS as string[]).includes(game.occasion)) props.occasion = game.occasion;
	if (game?.rating && (RATINGS as string[]).includes(game.rating)) props.rating = game.rating;
	return props;
}

export function trackGame(name: GameEvent, game?: { occasion?: string; rating?: string } | null): void {
	if (!on()) return;
	try {
		track(name, eventProps(game));
	} catch {
		/* analytics must never break the game */
	}
}
