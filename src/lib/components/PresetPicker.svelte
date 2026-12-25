<script lang="ts">
	import type { PresetId } from '$lib/game/types';
	import { applyLook, presets } from '$lib/photo/process';

	let {
		value = $bindable<PresetId>('instant'),
		label = 'Film look',
		compact = false
	}: { value?: PresetId; label?: string; compact?: boolean } = $props();

	const uid = Math.random().toString(36).slice(2, 8);

	// One small painted scene (sky, sun, hills, a face-toned patch), graded with the
	// same pixel math as real photos, so each swatch shows the true look.
	const S = 64;
	function scene(): ImageData | null {
		if (typeof document === 'undefined') return null;
		const c = document.createElement('canvas');
		c.width = c.height = S;
		let x: CanvasRenderingContext2D | null = null;
		try {
			x = c.getContext('2d');
		} catch {
			return null; // test DOMs without canvas
		}
		if (!x) return null;
		const sky = x.createLinearGradient(0, 0, 0, S * 0.6);
		sky.addColorStop(0, '#5aa9e0');
		sky.addColorStop(1, '#bfe3f2');
		x.fillStyle = sky;
		x.fillRect(0, 0, S, S);
		x.fillStyle = '#ffd23f';
		x.beginPath();
		x.arc(S * 0.72, S * 0.26, S * 0.11, 0, Math.PI * 2);
		x.fill();
		x.fillStyle = '#3f8f4f';
		x.fillRect(0, S * 0.58, S, S);
		x.fillStyle = '#e0a47a';
		x.beginPath();
		x.arc(S * 0.3, S * 0.62, S * 0.13, 0, Math.PI * 2);
		x.fill();
		x.fillStyle = '#c0392b';
		x.fillRect(S * 0.18, S * 0.76, S * 0.24, S * 0.24);
		return x.getImageData(0, 0, S, S);
	}

	function swatch(canvas: HTMLCanvasElement, id: PresetId) {
		const base = scene();
		const ctx = canvas.getContext('2d');
		if (!base || !ctx) return;
		const look = presets.find((p) => p.id === id)!.look;
		const img = new ImageData(new Uint8ClampedArray(base.data), S, S);
		applyLook(img.data, look, S, S);
		ctx.putImageData(img, 0, 0);
	}
</script>

<div class={['presets', { compact }]} role="radiogroup" aria-label={label} {@attach (el) => {
	// keep the chosen look in view in the sideways strip
	const on = compact ? el.querySelector<HTMLElement>('[aria-checked="true"]') : null;
	if (on && on.offsetLeft + on.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollLeft = on.offsetLeft - 8;
	void value;
}}>
	{#each presets as p (p.id)}
		<button
			type="button"
			role="radio"
			aria-checked={value === p.id}
			aria-describedby="pd-{uid}-{p.id}"
			class={{ on: value === p.id }}
			onclick={() => (value = p.id)}
		>
			<canvas class="sw" width={S} height={S} aria-hidden="true" {@attach (c) => swatch(c, p.id)}></canvas>
			<span class="lbl">{p.label}</span>
			<span class="sr-only" id="pd-{uid}-{p.id}">{p.description}</span>
		</button>
	{/each}
</div>

<style>
	.presets {
		display: grid;
		/* Wraps to fewer columns when the phone's text size is large. */
		grid-template-columns: repeat(auto-fill, minmax(max(64px, 5.4em), 1fr));
		gap: 8px;
	}
	.presets.compact {
		display: flex;
		overflow-x: auto;
		scroll-snap-type: x mandatory;
		padding-bottom: 4px;
	}
	.compact button {
		flex: 0 0 max(72px, 5.4em);
		scroll-snap-align: start;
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
		align-content: start;
		cursor: pointer;
		min-height: 44px;
	}
	button.on {
		background: color-mix(in srgb, var(--accent) 35%, transparent);
		outline: 2px solid currentColor;
		outline-offset: -2px;
	}
	.sw {
		width: 100%;
		aspect-ratio: 1;
		border-radius: 6px;
		border: 3px solid #fbf8f1;
		display: block;
	}
	.lbl {
		text-align: center;
		line-height: 1.15;
		overflow-wrap: break-word;
	}
</style>
