<script lang="ts">
	import type { PresetId } from '$lib/game/types';
	import { presets } from '$lib/photo/process';

	let { value = $bindable<PresetId>('warm') }: { value?: PresetId } = $props();

	// CSS stand-ins for the swatches (the real look is applied with pixel math).
	const css: Record<PresetId, string> = {
		none: 'none',
		warm: 'sepia(0.25) saturate(1.15) brightness(1.04)',
		faded: 'contrast(0.8) saturate(0.75) brightness(1.08) sepia(0.1)',
		bw: 'grayscale(1) contrast(1.15)',
		punchy: 'contrast(1.25) saturate(1.4)'
	};
</script>

<div class="presets" role="radiogroup" aria-label="Photo look">
	{#each presets as p (p.id)}
		<button type="button" role="radio" aria-checked={value === p.id} class={{ on: value === p.id }} onclick={() => (value = p.id)}>
			<span class="sw" style="filter:{css[p.id]}"></span>
			<span class="lbl">{p.label}</span>
		</button>
	{/each}
</div>

<style>
	.presets {
		display: grid;
		/* Wraps to fewer columns when the phone's text size is large. */
		grid-template-columns: repeat(auto-fill, minmax(max(56px, 4.6em), 1fr));
		gap: 8px;
	}
	button {
		border: 0;
		background: none;
		padding: 4px;
		border-radius: 12px;
		color: inherit;
		font: 600 0.8125rem Rubik, sans-serif;
		display: grid;
		gap: 4px;
		justify-items: center;
		cursor: pointer;
		min-height: 44px;
	}
	button.on {
		background: color-mix(in srgb, var(--accent) 35%, transparent);
	}
	.sw {
		width: 100%;
		aspect-ratio: 1;
		border-radius: 6px;
		border: 3px solid #fbf8f1;
		background:
			radial-gradient(circle at 70% 30%, #ffd23f 0 14%, transparent 15%),
			linear-gradient(180deg, #7cc6e8 0 55%, #3f8f4f 55% 100%);
	}
	.lbl {
		text-align: center;
		line-height: 1.1;
		overflow-wrap: break-word;
	}
</style>
