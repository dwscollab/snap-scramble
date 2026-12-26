<script lang="ts">
	// A slim sideways strip of film looks for the dark camera and review screens.
	// Each swatch is a tiny copy of your own photo (or the live camera) in that look.
	import type { PresetId } from '$lib/game/types';
	import { applyLook, presetInfo, presets } from '$lib/photo/process';

	let {
		value = $bindable<PresetId>('none'),
		draw = null,
		refreshMs = 0,
		version = 0
	}: {
		value?: PresetId;
		/** Paints the current picture as an n×n square, or returns false if it isn't ready yet. */
		draw?: ((ctx: CanvasRenderingContext2D, n: number) => boolean) | null;
		/** Repaint every so often (the live camera); 0 paints once per version. */
		refreshMs?: number;
		/** Bump to repaint, e.g. when a new photo is loaded. */
		version?: number;
	} = $props();

	const SW = 40;
	const uid = Math.random().toString(36).slice(2, 8);
	const swatches = new Map<PresetId, HTMLCanvasElement>();

	function paintFallback(c: HTMLCanvasElement, id: PresetId) {
		let ctx: CanvasRenderingContext2D | null = null;
		try {
			ctx = c.getContext('2d');
		} catch {
			return; // test DOMs without canvas
		}
		if (!ctx) return;
		const g = ctx.createLinearGradient(0, 0, 0, SW);
		g.addColorStop(0, '#5aa9e0');
		g.addColorStop(0.5, '#e0a47a');
		g.addColorStop(1, '#3f8f4f');
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, SW, SW);
		const img = ctx.getImageData(0, 0, SW, SW);
		applyLook(img.data, presetInfo(id).look, SW, SW);
		ctx.putImageData(img, 0, 0);
	}
	function register(id: PresetId) {
		return (c: HTMLCanvasElement) => {
			swatches.set(id, c);
			paintFallback(c, id);
			return () => swatches.delete(id);
		};
	}

	$effect(() => {
		void version;
		const paintWith = draw;
		if (!paintWith) return;
		const src = document.createElement('canvas');
		src.width = src.height = SW;
		const sctx = src.getContext('2d', { willReadFrequently: true });
		if (!sctx) return;
		const paint = () => {
			if (!paintWith(sctx, SW)) return;
			const base = sctx.getImageData(0, 0, SW, SW);
			for (const [id, c] of swatches) {
				const img = new ImageData(new Uint8ClampedArray(base.data), SW, SW);
				applyLook(img.data, presetInfo(id).look, SW, SW);
				c.getContext('2d')?.putImageData(img, 0, 0);
			}
		};
		paint();
		if (!refreshMs) return;
		const timer = setInterval(paint, refreshMs);
		return () => clearInterval(timer);
	});

	// keep the chosen look in view
	let strip = $state<HTMLDivElement>();
	$effect(() => {
		void value;
		strip?.querySelector<HTMLElement>('[aria-checked="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
	});
</script>

<div class="looks" role="radiogroup" aria-label="Film look" bind:this={strip}>
	{#each presets as p (p.id)}
		<button type="button" role="radio" aria-checked={value === p.id} aria-describedby="look-{uid}-{p.id}" onclick={() => (value = p.id)}>
			<canvas class="sw" width={SW} height={SW} aria-hidden="true" {@attach register(p.id)}></canvas>
			<span>{p.label}</span>
			<span class="sr-only" id="look-{uid}-{p.id}">{p.description}</span>
		</button>
	{/each}
</div>

<style>
	.looks {
		flex: none;
		display: flex;
		gap: 6px;
		overflow-x: auto;
		scroll-snap-type: x proximity;
		padding: 2px 24px;
		scroll-padding-inline: 24px;
		scrollbar-width: none;
		/* fade the ends so a chip at the edge reads as "more this way", not cut off */
		-webkit-mask-image: linear-gradient(to right, transparent, #000 24px, #000 calc(100% - 24px), transparent);
		mask-image: linear-gradient(to right, transparent, #000 24px, #000 calc(100% - 24px), transparent);
	}
	.looks::-webkit-scrollbar {
		display: none;
	}
	button {
		flex: 0 0 auto;
		scroll-snap-align: center;
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 48px;
		padding: 4px 14px 4px 4px;
		border-radius: 999px;
		border: 2px solid transparent;
		background: #1e1e22;
		color: #fff;
		font: inherit;
		font-size: 0.8125rem;
		font-weight: 600;
		white-space: nowrap;
		cursor: pointer;
	}
	button[aria-checked='true'] {
		border-color: var(--accent);
		background: #2e2e33;
	}
	button:focus-visible {
		outline: 3px solid #fff;
		outline-offset: 2px;
	}
	.sw {
		width: 38px;
		height: 38px;
		border-radius: 50%;
		display: block;
		flex: none;
	}
</style>
