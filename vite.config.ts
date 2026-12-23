import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [sveltekit()],
	define: {
		__DEMO_STATIC__: JSON.stringify(process.env.DEMO_STATIC === '1')
	},
	// Component smoke tests mount Svelte in jsdom, so use the browser build of Svelte.
	resolve: process.env.VITEST ? { conditions: ['browser'] } : undefined,
	test: { include: ['src/**/*.test.ts'] }
});
