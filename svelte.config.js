import adapterVercel from '@sveltejs/adapter-vercel';
import adapterStatic from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// DEMO_STATIC=1 builds a phone-playable demo: a static single-page app with
// hash routing (works from any static host, no server), every service mocked.
const demo = process.env.DEMO_STATIC === '1';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),
	kit: {
		adapter: demo
			? adapterStatic({ pages: 'build-demo', assets: 'build-demo', fallback: 'index.html', strict: false })
			: adapterVercel(),
		router: { type: demo ? 'hash' : 'pathname' },
		// Some static hosts reserve names that start with _, so the demo uses app/.
		appDir: demo ? 'app' : '_app',
		paths: { relative: true },
		// Registered by hand in +layout.svelte so the demo (sandboxed frame) skips it.
		serviceWorker: { register: false },
		// Phones that keep a game open notice a new deploy within a minute (see +layout.svelte).
		version: { pollInterval: demo ? 0 : 60_000 },
		env: { publicPrefix: 'PUBLIC_' }
	}
};

export default config;
