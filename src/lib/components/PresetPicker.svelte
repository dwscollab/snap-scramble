<script lang="ts">
	// Film look picker: a wrapping row of chips, each with a small color swatch
	// graded by the same pixel math as real photos. No pictures.
	import type { PresetId } from '$lib/game/types';
	import { applyLook, presets } from '$lib/photo/process';

	let {
		value = $bindable<PresetId>('instant'),
		label = 'Film look',
		compact = false
	}: { value?: PresetId; label?: string; compact?: boolean } = $props();

	const uid = Math.random().toString(36).slice(2, 8);
	const S = 24;

	function swatch(canvas: HTMLCanvasElement, id: PresetId) {
		let ctx: CanvasRenderingContext2D | null = null;
		try {
			ctx = canvas.getContext('2d');
		} catch {
			return; // test DOMs without canvas
		}
		if (!ctx) return;
		const g = ctx.createLinearGradient(0, 0, S, S);
		g.addColorStop(0, '#5aa9e0');
		g.addColorStop(0.5, '#e0a47a');
		g.addColorStop(1, '#3f8f4f');
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, S, S);
		const look = presets.find((p) => p.id === id)!.look;
		const img = ctx.getImageData(0, 0, S, S);
		applyLook(img.data, look, S, S);
		ctx.putImageData(img, 0, 0);
	}
</script>

<div class={['presets', { compact }]} role="radiogroup" aria-label={label}>
	{#each presets as p (p.id)}
		<button type="button" role="radio" aria-checked={value === p.id} aria-describedby="pp-{uid}-{p.id}" onclick={() => (value = p.id)}>
			<canvas class="sw" width={S} height={S} aria-hidden="true" {@attach (c) => swatch(c, p.id)}></canvas>
			<span>{p.label}</span>
			<span class="sr-only" id="pp-{uid}-{p.id}">{p.description}</span>
		</button>
	{/each}
</div>

<style>
	.presets {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.presets.compact {
		flex-wrap: nowrap;
		overflow-x: auto;
		padding-bottom: 4px;
	}
	button {
		flex: 0 0 auto;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 6px 14px 6px 6px;
		border-radius: 999px;
		border: 1.5px solid var(--field-line);
		background: transparent;
		color: inherit;
		font: 600 0.875rem var(--body-font);
		white-space: nowrap;
		cursor: pointer;
	}
	button[aria-checked='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.sw {
		width: 28px;
		height: 28px;
		border-radius: 50%;
		display: block;
		flex: none;
	}
</style>
