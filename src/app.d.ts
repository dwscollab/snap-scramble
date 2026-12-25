import type { SupabaseClient, User } from '@supabase/supabase-js';

declare global {
	const __DEMO_STATIC__: boolean;
	interface Window {
		__snapAfterDark?: boolean;
	}
	namespace App {
		interface Locals {
			supabase: SupabaseClient | null;
			getUser: () => Promise<User | null>;
		}
		// interface Error {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
