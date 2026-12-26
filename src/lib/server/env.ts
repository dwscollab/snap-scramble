// Server-only settings. Nothing here reaches the browser.
import { env } from '$env/dynamic/private';
import { env as pub } from '$env/dynamic/public';

const has = (v: string | undefined) => !!v && v.trim() !== '';

export const serverEnv = {
	supabaseUrl: pub.PUBLIC_SUPABASE_URL ?? '',
	supabaseAnonKey: pub.PUBLIC_SUPABASE_ANON_KEY ?? '',
	supabaseServiceKey: env.SUPABASE_SERVICE_ROLE_KEY ?? '',
	r2: {
		accountId: env.R2_ACCOUNT_ID ?? '',
		accessKeyId: env.R2_ACCESS_KEY_ID ?? '',
		secretAccessKey: env.R2_SECRET_ACCESS_KEY ?? '',
		bucket: env.R2_BUCKET ?? ''
	},
	googleServerKey: env.GOOGLE_MAPS_SERVER_KEY ?? '',
	anthropicKey: env.ANTHROPIC_API_KEY ?? '',
	lightModel: env.CLAUDE_LIGHT_MODEL || 'claude-haiku-5-5',
	heavyModel: env.CLAUDE_HEAVY_MODEL || 'claude-sonnet-5-6',
	cronSecret: env.CRON_SECRET ?? '',
	/** Optional: Ticketmaster Discovery API key, for events near a game. */
	ticketmasterKey: env.TICKETMASTER_API_KEY ?? ''
};

export const enabled = {
	supabase: has(serverEnv.supabaseUrl) && has(serverEnv.supabaseServiceKey),
	r2: has(serverEnv.r2.accountId) && has(serverEnv.r2.accessKeyId) && has(serverEnv.r2.secretAccessKey) && has(serverEnv.r2.bucket),
	google: has(serverEnv.googleServerKey),
	claude: has(serverEnv.anthropicKey)
};
