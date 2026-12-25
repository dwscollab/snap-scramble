<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { ui } from '$lib/ui/theme.svelte';
	import { demoBuild, isMock } from '$lib/services/env';
	import { startAnalytics } from '$lib/analytics';

	startAnalytics();

	let { children } = $props();

	$effect(() => {
		document.documentElement.dataset.theme = ui.theme;
		if (ui.afterDark || ui.gameAfterDark) document.documentElement.dataset.afterdark = 'on';
		else delete document.documentElement.dataset.afterdark;
	});

	onMount(() => {
		// Offline shell (skipped in the demo, whose sandboxed frame refuses service workers).
		if (!demoBuild && 'serviceWorker' in navigator) {
			navigator.serviceWorker.register('/service-worker.js', { type: 'module' }).catch(() => {});
		}
	});
</script>

{#if isMock}
	<aside class="demo-strip" aria-label="Demo mode">
		{demoBuild ? 'Demo' : 'Local mode'}: everything stays on this phone. Add demo players to try votes and the leaderboard.
	</aside>
{/if}

{@render children()}

<style>
	.demo-strip {
		display: block;
		font-size: 0.8125rem;
		padding: calc(6px + var(--safe-t)) 14px 6px;
		text-align: center;
		background: rgba(0, 0, 0, 0.25);
		color: var(--muted);
	}
</style>
