<script lang="ts">
	// Full-screen camera, laid out like a phone's own camera so nothing needs
	// scrolling: the prompt on one line at the top, the square viewfinder as large
	// as fits (it is exactly the crop that gets printed), a strip of film looks
	// with tiny live previews, then zoom, the shutter and flip in thumb reach.
	// Works in Safari on iPhone (also as a home-screen app) and Chrome on Android.
	// If the browser won't open the camera, the sheet falls back to the camera app.
	import { onDestroy } from 'svelte';
	import type { GamePrompt, PresetId } from '$lib/game/types';
	import { applyLook, presetInfo, presets } from '$lib/photo/process';

	let {
		prompt,
		preset = $bindable<PresetId>('none'),
		onshot,
		onunavailable,
		oncancel
	}: {
		prompt: Pick<GamePrompt, 'text' | 'points'> & Partial<Pick<GamePrompt, 'passengersOnly' | 'involvesPeople' | 'place'>>;
		/** The film look, previewed live in the window and kept for the edit step. */
		preset?: PresetId;
		/** A square canvas of exactly what was inside the frame. */
		onshot: (square: HTMLCanvasElement) => void;
		onunavailable: (reason: string) => void;
		oncancel: () => void;
	} = $props();

	let video = $state<HTMLVideoElement>();
	let stream: MediaStream | null = null;
	let facing = $state<'environment' | 'user'>('environment');
	let zoom = $state(1);
	let ready = $state(false);
	let status = $state('Opening the camera…');
	let canFlip = $state(false);
	let promptEl = $state<HTMLElement>();

	// Focus the prompt for screen readers, and stop the page behind from scrolling.
	$effect(() => {
		promptEl?.focus();
		const html = document.documentElement;
		const before = html.style.overflow;
		html.style.overflow = 'hidden';
		return () => (html.style.overflow = before);
	});

	// --- the square fills whatever room is left between the top bar and the controls ---
	let stage = $state<HTMLDivElement>();
	let side = $state(320);
	$effect(() => {
		if (!stage) return;
		const el = stage;
		const fit = () => (side = Math.max(160, Math.floor(Math.min(el.clientWidth, el.clientHeight))));
		fit();
		const ro = new ResizeObserver(fit);
		ro.observe(el);
		return () => ro.disconnect();
	});

	async function open() {
		stop();
		ready = false;
		status = 'Opening the camera…';
		try {
			if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
			// A full-resolution 4:3 stream (what phone cameras use for photos). The square
			// is cut from the middle, so a sharp source keeps the preview and print crisp.
			stream = await navigator.mediaDevices.getUserMedia({
				audio: false,
				video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1920 } }
			});
			if (!video) return;
			video.srcObject = stream;
			await video.play();
			ready = true;
			status = 'Camera ready. Line up the shot inside the square.';
			const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
			canFlip = cams.length > 1;
		} catch (e) {
			stop();
			const name = e instanceof DOMException ? e.name : '';
			onunavailable(
				name === 'NotAllowedError'
					? "Camera access is off for this page, so your phone's camera app will open instead."
					: "The camera view isn't available here, so your phone's camera app will open instead."
			);
		}
	}

	function stop() {
		stream?.getTracks().forEach((t) => t.stop());
		stream = null;
	}

	$effect(() => {
		void facing;
		if (video) void open();
		return stop;
	});
	onDestroy(stop);

	/** Draw the centered square of the current frame (after zoom) into ctx at size n. */
	function drawSquare(ctx: CanvasRenderingContext2D, n: number, z = zoom) {
		const v = video!;
		const s = Math.min(v.videoWidth, v.videoHeight) / z;
		ctx.save();
		if (facing === 'user') {
			ctx.translate(n, 0);
			ctx.scale(-1, 1);
		}
		ctx.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, n, n);
		ctx.restore();
	}

	// --- live film look: grade a copy of the frame at close to screen sharpness ---
	let live = $state<HTMLCanvasElement>();
	const showLive = $derived(ready && preset !== 'none');
	const target = $derived(Math.min(720, Math.round(side * (typeof devicePixelRatio === 'number' ? Math.min(devicePixelRatio, 2) : 2))));
	$effect(() => {
		if (!showLive || !live || !video) return;
		const canvas = live;
		const ctx = canvas.getContext('2d', { willReadFrequently: true });
		if (!ctx) return;
		const look = presetInfo(preset).look;
		void zoom;
		void facing;
		let size = target;
		let raf = 0;
		let last = 0;
		let frame = 0;
		let slow = 0;
		const draw = (t: number) => {
			raf = requestAnimationFrame(draw);
			if (t - last < 55 || !video?.videoWidth) return;
			last = t;
			if (canvas.width !== size) canvas.width = canvas.height = size;
			const t0 = performance.now();
			drawSquare(ctx, size);
			const img = ctx.getImageData(0, 0, size, size);
			// grain moves a little each frame, like real film
			applyLook(img.data, look, size, size, ++frame % 64);
			ctx.putImageData(img, 0, 0);
			// a slower phone gets a slightly smaller preview rather than a stutter
			if (performance.now() - t0 > 40) {
				if (++slow > 4 && size > 300) {
					size = Math.round(size * 0.85);
					slow = 0;
				}
			} else slow = 0;
		};
		raf = requestAnimationFrame(draw);
		return () => cancelAnimationFrame(raf);
	});

	// --- look strip: each swatch is a tiny live preview of the camera in that look ---
	const swatches = new Map<PresetId, HTMLCanvasElement>();
	const SW = 40;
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
	function registerSwatch(id: PresetId) {
		return (c: HTMLCanvasElement) => {
			swatches.set(id, c);
			paintFallback(c, id);
			return () => swatches.delete(id);
		};
	}
	$effect(() => {
		if (!ready || !video) return;
		const src = document.createElement('canvas');
		src.width = src.height = SW;
		const sctx = src.getContext('2d', { willReadFrequently: true });
		if (!sctx) return;
		const paint = () => {
			if (!video?.videoWidth) return;
			drawSquare(sctx, SW, 1);
			const base = sctx.getImageData(0, 0, SW, SW);
			for (const [id, c] of swatches) {
				const img = new ImageData(new Uint8ClampedArray(base.data), SW, SW);
				applyLook(img.data, presetInfo(id).look, SW, SW);
				c.getContext('2d')?.putImageData(img, 0, 0);
			}
		};
		paint();
		const timer = setInterval(paint, 1200);
		return () => clearInterval(timer);
	});
	// keep the chosen look in view in the sideways strip
	let strip = $state<HTMLDivElement>();
	$effect(() => {
		void preset;
		strip?.querySelector<HTMLElement>('[aria-checked="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
	});

	// --- zoom: 1x, 2x, 3x chips, or pinch the window ---
	const zooms = [1, 2, 3];
	const pts = new Map<number, { x: number; y: number }>();
	let pinch = $state.raw<{ d: number; z: number } | null>(null);
	function down(e: PointerEvent) {
		pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (pts.size === 2) {
			const [a, b] = [...pts.values()];
			pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: zoom };
		}
	}
	function move(e: PointerEvent) {
		if (!pts.has(e.pointerId)) return;
		pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (pinch && pts.size === 2) {
			const [a, b] = [...pts.values()];
			zoom = Math.max(1, Math.min(3, (pinch.z * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d));
		}
	}
	function up(e: PointerEvent) {
		pts.delete(e.pointerId);
		if (pts.size < 2) pinch = null;
	}
	const zoomText = $derived(`${zoom.toFixed(1).replace(/\.0$/, '')}×`);
	const onChip = (z: number) => Math.abs(zoom - z) < 0.05;

	/** Grab the centered square (after zoom) from the current frame, matching what the window shows. */
	function shoot() {
		if (!video || !ready) return;
		const n = Math.round(Math.min(video.videoWidth, video.videoHeight) / zoom);
		const c = document.createElement('canvas');
		c.width = c.height = n;
		drawSquare(c.getContext('2d')!, n);
		stop();
		onshot(c);
	}
</script>

<div class="cam" role="dialog" aria-modal="true" aria-labelledby="cam-prompt">
	<header class="top">
		<button class="icon" onclick={oncancel} aria-label="Cancel and close the camera">
			<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" /></svg>
		</button>
		<p class="prompt" id="cam-prompt" tabindex="-1" bind:this={promptEl}>{prompt.text}</p>
		<span class="pts">{prompt.points} pts</span>
	</header>
	{#if prompt.passengersOnly || prompt.involvesPeople || prompt.place}
		<p class="tags">
			{#if prompt.passengersOnly}<span>Passengers only</span>{/if}
			{#if prompt.involvesPeople}<span>Ask people first</span>{/if}
			{#if prompt.place}<span>Counts near {prompt.place.name}</span>{/if}
		</p>
	{/if}

	<div class="stage" bind:this={stage}>
		<!-- Pinch to zoom; the 1x/2x/3x buttons below do the same for keyboard and screen readers. -->
		<div class="frame" style="width:{side}px; height:{side}px">
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
			<div
				class="window"
			role="img"
			aria-label="Camera view, square like the printed photo, with the {presetInfo(preset).label} look"
			onpointerdown={down}
			onpointermove={move}
			onpointerup={up}
			onpointercancel={up}
		>
			<!-- object-fit: cover in a square shows exactly the centered square that shoot() keeps -->
			<video bind:this={video} class={{ hidden: showLive }} playsinline muted autoplay aria-hidden="true" style="transform: scale({zoom}) {facing === 'user' ? 'scaleX(-1)' : ''}"></video>
			{#if showLive}<canvas bind:this={live} class="live" width={target} height={target} aria-hidden="true"></canvas>{/if}
			<span class="corner tl" aria-hidden="true"></span><span class="corner tr" aria-hidden="true"></span><span class="corner bl" aria-hidden="true"></span><span class="corner br" aria-hidden="true"></span>
			{#if pinch || (zoom > 1.01 && !zooms.some(onChip))}<span class="zoomread" aria-hidden="true">{zoomText}</span>{/if}
			{#if !ready}<span class="opening" aria-hidden="true">Opening the camera…</span>{/if}
		</div>
			<div class="zooms" role="group" aria-label="Zoom">
				{#each zooms as z (z)}
					<button type="button" aria-pressed={onChip(z)} aria-label="Zoom {z} times" onclick={() => (zoom = z)}>{z}×</button>
				{/each}
			</div>
		</div>
	</div>
	<p class="sr-only" role="status">{status}</p>

	<div class="looks" role="radiogroup" aria-label="Film look" bind:this={strip}>
		{#each presets as p (p.id)}
			<button type="button" role="radio" aria-checked={preset === p.id} aria-describedby="vf-look-{p.id}" onclick={() => (preset = p.id)}>
				<canvas class="sw" width={SW} height={SW} aria-hidden="true" {@attach registerSwatch(p.id)}></canvas>
				<span>{p.label}</span>
				<span class="sr-only" id="vf-look-{p.id}">{p.description}</span>
			</button>
		{/each}
	</div>

	<div class="controls">
		<span></span>
		<button class="shutter" onclick={shoot} disabled={!ready} aria-label="Take the photo"><span aria-hidden="true"></span></button>
		<div class="end">
			{#if canFlip}
				<button class="icon flip" onclick={() => (facing = facing === 'user' ? 'environment' : 'user')} aria-label={facing === 'user' ? 'Switch to the back camera' : 'Switch to the selfie camera'}>
					<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.6-4.5M4 13a8 8 0 0 0 14.6 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /><path d="M5 3v4h4M19 21v-4h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
				</button>
			{/if}
		</div>
	</div>
</div>

<style>
	.cam {
		position: fixed;
		inset: 0;
		z-index: 60;
		height: 100vh;
		height: 100dvh;
		display: flex;
		flex-direction: column;
		gap: 8px;
		background: #0b0b0c;
		color: #fff;
		padding: calc(8px + env(safe-area-inset-top)) max(10px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(10px, env(safe-area-inset-left));
		overscroll-behavior: contain;
		touch-action: manipulation;
	}
	.top {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 10px;
	}
	.prompt {
		margin: 0;
		font-weight: 700;
		font-size: 1rem;
		line-height: 1.25;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.cam .prompt:focus,
	.cam .prompt:focus-visible {
		outline: none;
	}
	.pts {
		font-weight: 700;
		font-size: 0.8125rem;
		background: var(--accent);
		color: var(--accent-ink);
		padding: 4px 10px;
		border-radius: 999px;
		white-space: nowrap;
	}
	.tags {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.tags span {
		font-size: 0.8125rem;
		font-weight: 600;
		background: #2a2a2e;
		padding: 2px 10px;
		border-radius: 999px;
	}
	.icon {
		width: 44px;
		height: 44px;
		flex: none;
		border-radius: 50%;
		border: 0;
		background: #2a2a2e;
		color: #fff;
		display: grid;
		place-items: center;
		cursor: pointer;
	}
	.stage {
		flex: 1 1 auto;
		min-height: 0;
		display: grid;
		place-items: center;
	}
	.frame {
		position: relative;
	}
	.window {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		background: #111;
		border-radius: 6px;
		touch-action: none;
	}
	video {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
		transform-origin: center;
	}
	video.hidden {
		/* keep playing (iOS pauses hidden video) but show the graded copy instead */
		opacity: 0;
	}
	.live {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		display: block;
	}
	.corner {
		position: absolute;
		width: 22px;
		height: 22px;
		border: 3px solid rgba(255, 255, 255, 0.9);
	}
	.tl {
		top: 10px;
		left: 10px;
		border-right: 0;
		border-bottom: 0;
	}
	.tr {
		top: 10px;
		right: 10px;
		border-left: 0;
		border-bottom: 0;
	}
	.bl {
		bottom: 10px;
		left: 10px;
		border-right: 0;
		border-top: 0;
	}
	.br {
		bottom: 10px;
		right: 10px;
		border-left: 0;
		border-top: 0;
	}
	.zoomread,
	.opening {
		position: absolute;
		left: 50%;
		transform: translateX(-50%);
		background: rgba(0, 0, 0, 0.65);
		padding: 4px 12px;
		border-radius: 999px;
		font-weight: 700;
		font-size: 0.875rem;
		white-space: nowrap;
	}
	.zoomread {
		bottom: 66px;
	}
	.opening {
		top: 46%;
	}
	.looks {
		flex: none;
		display: flex;
		gap: 6px;
		overflow-x: auto;
		scroll-snap-type: x proximity;
		padding: 2px;
		scrollbar-width: none;
	}
	.looks::-webkit-scrollbar {
		display: none;
	}
	.looks button {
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
	.looks button[aria-checked='true'] {
		border-color: var(--accent);
		background: #2e2e33;
	}
	.sw {
		width: 38px;
		height: 38px;
		border-radius: 50%;
		display: block;
		flex: none;
	}
	.controls {
		flex: none;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: 8px;
	}
	.zooms {
		position: absolute;
		left: 50%;
		bottom: 10px;
		transform: translateX(-50%);
		display: flex;
		gap: 2px;
		background: rgba(0, 0, 0, 0.55);
		border-radius: 999px;
		padding: 2px;
	}
	.zooms button {
		min-width: 44px;
		min-height: 44px;
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: #fff;
		font: inherit;
		font-size: 0.875rem;
		font-weight: 700;
		cursor: pointer;
	}
	.zooms button[aria-pressed='true'] {
		color: var(--accent);
		background: rgba(0, 0, 0, 0.6);
	}
	.end {
		justify-self: end;
	}
	.shutter {
		width: 78px;
		height: 78px;
		border-radius: 50%;
		border: 4px solid #fff;
		background: transparent;
		display: grid;
		place-items: center;
		cursor: pointer;
	}
	.shutter span {
		width: 62px;
		height: 62px;
		border-radius: 50%;
		background: #fff;
		transition: transform 80ms;
	}
	.shutter:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
	.shutter:active span {
		transform: scale(0.9);
	}
	.cam :focus-visible {
		outline: 3px solid #fff;
		outline-offset: 2px;
	}
	@media (prefers-reduced-motion: reduce) {
		.shutter span {
			transition: none;
		}
	}
</style>
