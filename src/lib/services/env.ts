// Which adapters are on. Every external service has a mock, so the app runs with
// no keys at all. Real keys switch adapters on (see .env.example and README).
import { env } from '$env/dynamic/public';

export const demoBuild: boolean = typeof __DEMO_STATIC__ !== 'undefined' && __DEMO_STATIC__;

function on(v: string | undefined): boolean {
	return !!v && v.trim() !== '';
}

export const services = {
	/** Supabase for game data, sign-in and live updates; otherwise a local, single-device mock. */
	backend: !demoBuild && on(env.PUBLIC_SUPABASE_URL) && on(env.PUBLIC_SUPABASE_ANON_KEY) ? ('supabase' as const) : ('mock' as const),
	/** Google Maps in the browser; otherwise a drawn map. */
	maps: !demoBuild && on(env.PUBLIC_GOOGLE_MAPS_KEY) ? ('google' as const) : ('mock' as const),
	/** Server AI routes (Claude) when the deploy says so; otherwise canned lines and a demo judge. */
	ai: !demoBuild && env.PUBLIC_AI_MODE === 'server' ? ('server' as const) : ('mock' as const),
	/** Server geocoding and places when the deploy says so. */
	geo: !demoBuild && env.PUBLIC_GEO_MODE === 'server' ? ('server' as const) : ('mock' as const)
};

export const publicEnv = {
	supabaseUrl: env.PUBLIC_SUPABASE_URL ?? '',
	supabaseAnonKey: env.PUBLIC_SUPABASE_ANON_KEY ?? '',
	mapsKey: env.PUBLIC_GOOGLE_MAPS_KEY ?? '',
	mapId: env.PUBLIC_GOOGLE_MAP_ID || 'DEMO_MAP_ID'
};

/** Mock mode is a single-device demo: simulated players and a simulated route are offered. */
export const isMock = services.backend === 'mock';
