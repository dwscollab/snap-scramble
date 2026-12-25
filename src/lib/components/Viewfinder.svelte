<script lang="ts">
	// Live camera inside the app, framed exactly like the final print: the square
	// window is the crop, and everything outside it is never kept. Works in
	// Safari on iPhone (also as a home-screen app) and Chrome on Android. If the
	// browser won't open the camera, the sheet falls back to the phone's camera app.
	import { onDestroy } from 'svelte';
	import type { PresetId } from '$lib/game/types';
	import { applyLook, presetInfo } from '$lib/photo/process';
	import PresetPicker from './PresetPicker.svelte';

	let {
		caption,
		preset = $bindable<PresetId>('none'),
		onshot,
		onunavailable
	}: {
		caption: string;
		/** The film look, previewed live in the window and kept for the edit step. */
		preset?: PresetId;
		/** A square canvas of exactly what was inside the frame. */
		onshot: (square: HTMLCanvasElement) => void;
		onunavailable: (reason: string) => void;
	} = $props();

	let video = $state<HTMLVideoElement>();
	let stream: MediaStream | null = null;
	let facing = $state<'environment' | 'user'>('environment');
	let zoom = $state(1);
	let ready = $state(false);
	let status = $state('Opening the camera…');
	let canFlip = $state(false);

	async function open() {
		stop();
		ready = false;
		status = 'Opening the camera…';
		try {
			if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
			stream = await navigator.mediaDevices.getUserMedia({
				audio: false,
				video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1920 } }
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
					? 'Camera access is off for this page, so your phone\'s camera app will open instead.'
					: 'The camera view isn\'t available here, so your phone\'s camera app will open instead.'
			);
		}
	}

	function stop() {
		stream?.getTracks().forEach((t) => t.stop());
		stream = null;
	}

	// --- live film look: grade a small copy of the frame about 20 times a second ---
	let live = $state<HTMLCanvasElement>();
	const LIVE = 260;
	const showLive = $derived(ready && preset !== 'none');
	$effect(() => {
		if (!showLive || !live || !video) return;
		const ctx = live.getContext('2d', { willReadFrequently: true });
		if (!ctx) return;
		const look = presetInfo(preset).look;
		const v = video;
		const z = zoom;
		const mirror = facing === 'user';
		let raf = 0;
		let last = 0;
		let frame = 0;
		const draw = (t: number) => {
			raf = requestAnimationFrame(draw);
			if (t - last < 48 || !v.videoWidth) return;
			last = t;
			const side = Math.min(v.videoWidth, v.videoHeight) / z;
			ctx.save();
			if (mirror) {
				ctx.translate(LIVE, 0);
				ctx.scale(-1, 1);
			}
			ctx.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, LIVE, LIVE);
			ctx.restore();
			const img = ctx.getImageData(0, 0, LIVE, LIVE);
			// grain moves a little each frame, like real film
			applyLook(img.data, look, LIVE, LIVE, ++frame % 64);
			ctx.putImageData(img, 0, 0);
		};
		raf = requestAnimationFrame(draw);
		return () => cancelAnimationFrame(raf);
	});

	$effect(() => {
		void facing;
		if (video) void open();
		return stop;
	});
	onDestroy(stop);

	/** Grab the centered square (after zoom) from the current frame, matching what the window shows. */
	function shoot() {
		if (!video || !ready) return;
		const vw = video.videoWidth;
		const vh = video.videoHeight;
		const side = Math.min(vw, vh) / zoom;
		const c = document.createElement('canvas');
		c.width = c.height = Math.round(side);
		const ctx = c.getContext('2d')!;
		if (facing === 'user') {
			// keep selfies as people see them in the mirror-style preview
			ctx.translate(c.width, 0);
			ctx.scale(-1, 1);
		}
		ctx.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, c.width, c.height);
		stop();
		onshot(c);
	}
</script>

<div class="finder">
	<div class="print">
		<div class="window" role="img" aria-label="Camera view, square like the printed photo, with the {presetInfo(preset).label} look">
			<!-- object-fit: cover in a square shows exactly the centered square that shoot() keeps -->
			<video bind:this={video} class={{ hidden: showLive }} playsinline muted autoplay aria-hidden="true" style="transform: scale({zoom}) {facing === 'user' ? 'scaleX(-1)' : ''}"></video>
			{#if showLive}<canvas bind:this={live} class="live" width={LIVE} height={LIVE} aria-hidden="true"></canvas>{/if}
			<span class="corner tl" aria-hidden="true"></span><span class="corner tr" aria-hidden="true"></span><span class="corner bl" aria-hidden="true"></span><span class="corner br" aria-hidden="true"></span>
		</div>
		<p class="strip">{caption}</p>
	</div>
	<p class="status small" role="status">{status}</p>
	<div class="looks"><PresetPicker bind:value={preset} label="Film look" compact /></div>
	<label class="slider">Zoom <input type="range" min="1" max="3" step="0.05" bind:value={zoom} aria-valuetext="{zoom.toFixed(1)} times" /></label>
	<div class="controls">
		{#if canFlip}
			<button class="btn quiet" onclick={() => (facing = facing === 'user' ? 'environment' : 'user')}>{facing === 'user' ? 'Back camera' : 'Selfie camera'}</button>
		{:else}
			<span></span>
		{/if}
		<button class="shutter" onclick={shoot} disabled={!ready} aria-label="Take the photo"><span aria-hidden="true"></span></button>
		<span></span>
	</div>
</div>

<style>
	.finder {
		display: grid;
		gap: 10px;
		justify-items: center;
	}
	.print {
		width: min(100%, 420px);
		background: var(--paper);
		padding: 12px 12px 0;
		box-shadow: var(--shadow);
	}
	.window {
		position: relative;
		aspect-ratio: 1;
		overflow: hidden;
		background: #111;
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
	.looks {
		width: 100%;
	}
	.corner {
		position: absolute;
		width: 22px;
		height: 22px;
		border: 3px solid rgba(255, 255, 255, 0.9);
	}
	.tl {
		top: 8px;
		left: 8px;
		border-right: 0;
		border-bottom: 0;
	}
	.tr {
		top: 8px;
		right: 8px;
		border-left: 0;
		border-bottom: 0;
	}
	.bl {
		bottom: 8px;
		left: 8px;
		border-right: 0;
		border-top: 0;
	}
	.br {
		bottom: 8px;
		right: 8px;
		border-left: 0;
		border-top: 0;
	}
	.strip {
		margin: 0;
		min-height: 48px;
		padding: 10px 2px;
		color: var(--paper-ink);
		font-weight: 600;
		font-size: 0.9375rem;
	}
	.status {
		margin: 0;
		text-align: center;
	}
	.slider {
		width: 100%;
		display: grid;
		grid-template-columns: minmax(4em, auto) minmax(0, 1fr);
		gap: 8px;
		align-items: center;
		font-weight: 600;
	}
	input[type='range'] {
		width: 100%;
		min-height: 44px;
		accent-color: var(--accent);
		margin: 0;
	}
	.controls {
		width: 100%;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: 8px;
	}
	.shutter {
		width: 76px;
		height: 76px;
		border-radius: 50%;
		border: 5px solid var(--card-ink);
		background: var(--card);
		display: grid;
		place-items: center;
		cursor: pointer;
	}
	.shutter span {
		width: 56px;
		height: 56px;
		border-radius: 50%;
		background: var(--accent);
		border: 2px solid var(--accent-ink);
	}
	.shutter:disabled {
		border-style: dashed;
		cursor: not-allowed;
	}
	.shutter:disabled span {
		background: var(--off-bg);
	}
	.shutter:active span {
		transform: scale(0.92);
	}
</style>
