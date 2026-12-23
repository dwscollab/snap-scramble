<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { ui } from '$lib/ui/theme.svelte';
	import { demoBuild, isMock } from '$lib/services/env';

	let { children } = $props();

	$effect(() => {
		document.documentElement.dataset.theme = ui.theme;
		if (ui.afterDark) document.documentElement.dataset.afterdark = 'on';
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
	<div class="demo-strip" role="note">
		{demoBuild ? 'Demo' : 'Local mode'}: everything stays on this phone. Add demo players to try votes and the leaderboard.
	</div>
{/if}

{@render children()}

<style>
	.demo-strip {
		font-size: 13px;
		padding: calc(6px + var(--safe-t)) 14px 6px;
		text-align: center;
		background: rgba(0, 0, 0, 0.25);
		color: var(--muted);
	}
</style>
