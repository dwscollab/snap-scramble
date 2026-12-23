import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { enabled, serverEnv } from './env';

let admin: SupabaseClient | null = null;

/** Service-role client: bypasses RLS, so only use it after checking the caller. */
export function supabaseAdmin(): SupabaseClient {
	if (!enabled.supabase) throw new Error('Supabase is not configured');
	admin ??= createClient(serverEnv.supabaseUrl, serverEnv.supabaseServiceKey, {
		auth: { persistSession: false, autoRefreshToken: false }
	});
	return admin;
}
