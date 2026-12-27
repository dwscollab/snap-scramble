<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { updated } from '$app/state';
	import { ui } from '$lib/ui/theme.svelte';
	import { demoBuild, isMock } from '$lib/services/env';
	import { startAnalytics } from '$lib/analytics';

	startAnalytics();

	let { children } = $props();

	// A newer version is live: the next page change loads it in full, and a small bar offers it now.
	beforeNavigate(({ to, willUnload }) => {
		if (updated.current && !willUnload && to?.url) location.href = to.url.href;
	});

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
		{demoBuild ? 'Demo' : 'Local mode'}: everything stays on this phone.
	</aside>
{/if}

{@render children()}

{#if updated.current}
	<div class="update" role="status">
		<span>A new version of Snap Scramble is ready.</span>
		<button type="button" onclick={() => location.reload()}>Reload</button>
	</div>
{/if}

<style>
	.update {
		position: fixed;
		left: 12px;
		right: 12px;
		bottom: calc(12px + var(--safe-b, 0px));
		z-index: 50;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 10px 12px 10px 16px;
		border-radius: 14px;
		background: #111;
		color: #fff;
		font-size: 0.875rem;
		box-shadow: 0 6px 24px rgba(0, 0, 0, 0.25);
	}
	.update button {
		flex: none;
		min-height: 36px;
		padding: 0 14px;
		border: 0;
		border-radius: 999px;
		background: #fff;
		color: #111;
		font: 700 0.875rem var(--body-font);
		cursor: pointer;
	}
	.demo-strip {
		display: block;
		font-size: 0.8125rem;
		padding: calc(6px + var(--safe-t)) 14px 6px;
		text-align: center;
		background: var(--bg2);
		color: var(--muted);
	}
</style>
