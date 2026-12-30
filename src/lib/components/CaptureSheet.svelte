<script lang="ts">
	import PlaceMap from './PlaceMap.svelte';
	import { isBlurTest } from '$lib/game/rules';
	import PoseFigure from './PoseFigure.svelte';
	import { isMystery, placeLabel } from '$lib/game/mystery';
	import { nearLabel } from '$lib/game/route';
	// Shoot (or pick) -> line up the square and edit with the player's preset -> post.
	// The camera view is square like the print, so what you see is what's kept.
	// GPS starts the moment the camera opens and again at the shutter.
	import type { GamePrompt, PhotoLocation, PresetId } from '$lib/game/types';
	import type { GameSession } from '$lib/game/session.svelte';
	import { canvasToBlob, captionColors, captionFonts, decodeImage, dims, noEdits, presetInfo, processPhoto, renderSquare, type Decoded, type Edits } from '$lib/photo/process';
	import Viewfinder from './Viewfinder.svelte';
	import LookStrip from './LookStrip.svelte';
	import { trackGame } from '$lib/analytics';
	import { pickLocation, startFix } from '$lib/photo/location';
	import { enqueue, flush } from '$lib/photo/queue';
	import { isMock } from '$lib/services/env';
	import { tuning } from '$lib/game/config';
	import { untrack } from 'svelte';

	let { session, prompt, onclose }: { session: GameSession; prompt: GamePrompt; onclose: (posted: boolean) => void } = $props();

	let stage = $state<'pick' | 'live' | 'edit' | 'posting'>('pick');
	let file = $state<Blob | null>(null);
	let cameraNote = $state<string | null>(null);
	let fromCamera = $state(true);
	let img = $state.raw<Decoded | null>(null);
	let edits = $state<Edits>(noEdits(untrack(() => session.player?.preset) ?? 'none'));
	let preview = $state<HTMLCanvasElement>();
	let error = $state<string | null>(null);
	let fix: Promise<PhotoLocation | null> | null = null;
	let titleEl = $state<HTMLElement>();
	// Move screen-reader and keyboard focus into the sheet when it opens.
	$effect(() => {
		titleEl?.focus();
	});
	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && stage !== 'posting') onclose(false);
	}

	function armGps(camera: boolean) {
		fromCamera = camera;
		error = null;
		fix = startFix();
	}

	function openCamera() {
		armGps(true);
		if (typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function') stage = 'live';
		else useCameraApp('This browser can\'t show a camera view, so your phone\'s camera app will open instead.');
	}
	function useCameraApp(note: string) {
		cameraNote = note + ' You\'ll line up the square right after.';
		stage = 'pick';
	}
	async function onShot(square: HTMLCanvasElement) {
		fix = startFix(); // fresh fix at the shutter
		fromCamera = true;
		const blob = await canvasToBlob(square, 0.92);
		file = blob;
		img = await decodeImage(blob);
		// keep the film look picked in the viewfinder
		edits = noEdits(edits.preset);
		stage = 'edit';
	}

	// --- line up the square: drag to move, pinch or slider to zoom, arrow keys too ---
	const free = $derived.by(() => {
		if (!img) return { x: 0, y: 0 };
		const { w, h } = dims(img);
		const side = Math.min(w, h) / edits.zoom;
		return { x: w - side, y: h - side };
	});
	const canMove = $derived(free.x > 1 || free.y > 1);
	const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
	const pointers = new Map<number, { x: number; y: number }>();
	let pinchStart: { d: number; zoom: number; angle: number; scale: number; turn: number } | null = null;
	// what a drag or pinch moves: the photo inside the square, or the typed text on top
	let target = $state<'photo' | 'text'>('photo');
	const hasText = $derived(!!edits.caption?.trim());
	let typedOnce = false;
	$effect(() => {
		// the first time someone types, gestures switch to the text so they can place it
		if (hasText && !typedOnce) {
			typedOnce = true;
			target = 'text';
		}
		if (!hasText) target = 'photo';
	});
	const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
	const wrapAngle = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
	function moveText(dxPx: number, dyPx: number) {
		if (!preview) return;
		const w = preview.getBoundingClientRect().width || 1;
		edits.textX = clamp01((edits.textX ?? 0.5) + dxPx / w);
		edits.textY = clamp01((edits.textY ?? 0.85) + dyPx / w);
	}

	function pan(dxPx: number, dyPx: number) {
		if (!img || !preview) return;
		const { w, h } = dims(img);
		const side = Math.min(w, h) / edits.zoom;
		const scale = side / preview.getBoundingClientRect().width; // image px per screen px
		if (free.x > 0) edits.offsetX = clamp1(edits.offsetX - (dxPx * scale) / (free.x / 2));
		if (free.y > 0) edits.offsetY = clamp1(edits.offsetY - (dyPx * scale) / (free.y / 2));
	}
	function onDown(e: PointerEvent) {
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (pointers.size === 2) {
			const [a, b] = [...pointers.values()];
			pinchStart = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: edits.zoom, angle: Math.atan2(b.y - a.y, b.x - a.x), scale: edits.textScale ?? 1, turn: edits.textAngle ?? 0 };
		}
	}
	function onMove(e: PointerEvent) {
		const prev = pointers.get(e.pointerId);
		if (!prev) return;
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (pointers.size === 2 && pinchStart) {
			const [a, b] = [...pointers.values()];
			const ratio = Math.hypot(a.x - b.x, a.y - b.y) / pinchStart.d;
			if (target === 'text') {
				edits.textScale = Math.max(0.4, Math.min(3, pinchStart.scale * ratio));
				edits.textAngle = Math.round(wrapAngle(pinchStart.turn + ((Math.atan2(b.y - a.y, b.x - a.x) - pinchStart.angle) * 180) / Math.PI));
			} else edits.zoom = Math.max(1, Math.min(3, pinchStart.zoom * ratio));
		} else if (pointers.size === 1) {
			if (target === 'text') moveText(e.clientX - prev.x, e.clientY - prev.y);
			else pan(e.clientX - prev.x, e.clientY - prev.y);
		}
	}
	function onUp(e: PointerEvent) {
		pointers.delete(e.pointerId);
		if (pointers.size < 2) pinchStart = null;
	}
	function onCropKey(e: KeyboardEvent) {
		const step = 0.1;
		const textKeys: Record<string, () => void> = {
			ArrowLeft: () => (edits.textX = clamp01((edits.textX ?? 0.5) - 0.03)),
			ArrowRight: () => (edits.textX = clamp01((edits.textX ?? 0.5) + 0.03)),
			ArrowUp: () => (edits.textY = clamp01((edits.textY ?? 0.85) - 0.03)),
			ArrowDown: () => (edits.textY = clamp01((edits.textY ?? 0.85) + 0.03)),
			'+': () => (edits.textScale = Math.min(3, (edits.textScale ?? 1) + 0.1)),
			'=': () => (edits.textScale = Math.min(3, (edits.textScale ?? 1) + 0.1)),
			'-': () => (edits.textScale = Math.max(0.4, (edits.textScale ?? 1) - 0.1)),
			'[': () => (edits.textAngle = wrapAngle((edits.textAngle ?? 0) - 5)),
			']': () => (edits.textAngle = wrapAngle((edits.textAngle ?? 0) + 5))
		};
		const keys: Record<string, () => void> = target === 'text' ? textKeys : {
			ArrowLeft: () => (edits.offsetX = clamp1(edits.offsetX - step)),
			ArrowRight: () => (edits.offsetX = clamp1(edits.offsetX + step)),
			ArrowUp: () => (edits.offsetY = clamp1(edits.offsetY - step)),
			ArrowDown: () => (edits.offsetY = clamp1(edits.offsetY + step)),
			'+': () => (edits.zoom = Math.min(3, edits.zoom + 0.1)),
			'=': () => (edits.zoom = Math.min(3, edits.zoom + 0.1)),
			'-': () => (edits.zoom = Math.max(1, edits.zoom - 0.1))
		};
		const fn = keys[e.key];
		if (fn) {
			e.preventDefault();
			fn();
		}
	}

	async function onFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		input.value = '';
		if (!f) return;
		file = f;
		try {
			img = await decodeImage(f);
			edits = noEdits(edits.preset);
			stage = 'edit';
		} catch {
			error = 'That photo couldn\'t be opened. Try taking it again.';
		}
	}

	// --- review screen: the square fills the room between the top bar and the controls ---
	let stageEl = $state<HTMLDivElement>();
	let side = $state(320);
	$effect(() => {
		if (!stageEl) return;
		const el = stageEl;
		const fit = () => (side = Math.max(160, Math.floor(Math.min(el.clientWidth, el.clientHeight))));
		fit();
		const ro = new ResizeObserver(fit);
		ro.observe(el);
		return () => ro.disconnect();
	});
	$effect(() => {
		if (stage !== 'edit' && stage !== 'posting') return;
		const html = document.documentElement;
		const before = html.style.overflow;
		html.style.overflow = 'hidden';
		return () => (html.style.overflow = before);
	});
	type Adjust = 'brightness' | 'contrast' | 'zoom';
	const adjusters: { id: Adjust; label: string }[] = [
		{ id: 'brightness', label: 'Light' },
		{ id: 'contrast', label: 'Contrast' },
		{ id: 'zoom', label: 'Zoom' }
	];
	let adjust = $state<Adjust>('brightness');
	// swatches show this photo, framed as it is now, in each look (repaints as img or framing change)
	const swatchPhoto = (ctx: CanvasRenderingContext2D, n: number) => {
		if (!img) return false;
		ctx.drawImage(renderSquare(img, { ...noEdits('none'), offsetX: edits.offsetX, offsetY: edits.offsetY, zoom: edits.zoom }, n, false), 0, 0);
		return true;
	};
	// Redraw the preview when the edits change, at close to screen sharpness.
	const previewSize = $derived(Math.min(720, Math.round(side * (typeof devicePixelRatio === 'number' ? Math.min(devicePixelRatio, 2) : 2))));
	$effect(() => {
		if ((stage !== 'edit' && stage !== 'posting') || !img || !preview) return;
		const e = { ...edits };
		const c = renderSquare(img, isBlurTest(e.caption) ? { ...e, caption: '' } : e, previewSize);
		preview.width = c.width;
		preview.height = c.height;
		preview.getContext('2d')!.drawImage(c, 0, 0);
	});

	async function post() {
		if (!img || !file || !session.playerId) return;
		stage = 'posting';
		error = null;
		try {
			const [processed, location] = await Promise.all([
				processPhoto(img, blurTest ? { ...edits, caption: '' } : edits),
				pickLocation({
					file,
					fix,
					fromCamera,
					demo: isMock && session.game ? session.game : null
				})
			]);
			const input = {
				playerId: session.playerId,
				promptId: prompt.id,
				image: processed.image,
				original: processed.original,
				judgeImage: processed.judge,
				preset: edits.preset as PresetId,
				blurTest: blurTest,
				location
			};
			if (isMock) {
				const be = await session.api();
				await be.submitPhoto(session.gameId, input);
			} else {
				// every photo waits on the phone and uploads in turn, one at a time, so several
				// quick shots (or a weak signal) never pile up or get lost
				try {
					await enqueue(session.gameId, input);
					void flush();
				} catch {
					// the phone won't store it (private browsing, storage full): send it straight away
					await (await session.api()).submitPhoto(session.gameId, input);
				}
			}
			trackGame('photo_posted', session.game);
			onclose(true);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Posting failed. Try again.';
			stage = 'edit';
		}
	}

	// prompts that ask for words have players type them here, printed on the photo
	// typing #blurtest as the caption blurs the photo as if the AI flagged it (for testing); it doesn't print
	const blurTest = $derived(isBlurTest(edits.caption));
	const captionAsked = $derived(/\bcaption\b/i.test(prompt.text));
	const placeNote = $derived(prompt.place ? `Photos count within about ${nearLabel(prompt.place.radiusKm || tuning.destinationRadiusKm)} of it.` : null);
</script>

<svelte:window onkeydown={onKey} />

{#if stage === 'live'}
	<Viewfinder {prompt} bind:preset={edits.preset} onshot={onShot} onunavailable={useCameraApp} oncancel={() => onclose(false)} />
{:else if stage === 'edit' || stage === 'posting'}
	<div class="review" role="dialog" aria-modal="true" aria-labelledby="review-prompt">
		<header class="top">
			<button class="icon" onclick={() => onclose(false)} disabled={stage === 'posting'} aria-label="Cancel and close">
				<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" /></svg>
			</button>
			<p class="rprompt" id="review-prompt" tabindex="-1" bind:this={titleEl}>{prompt.text}</p>
			<span class="pts">{prompt.points} pts</span>
		</header>

		<div class="stage" bind:this={stageEl}>
			<!-- A 2-D drag area with its own arrow-key handling: role="application" is the right fit, and Zoom below does the same job. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
			<div
				class="crop"
				style="width:{side}px; height:{side}px"
				role="application"
				aria-roledescription="photo framer"
				tabindex="0"
				aria-label="Square print preview with the {presetInfo(edits.preset).label} look"
				aria-describedby="crop-help"
				onpointerdown={onDown}
				onpointermove={onMove}
				onpointerup={onUp}
				onpointercancel={onUp}
				onkeydown={onCropKey}
			>
				<canvas bind:this={preview} class="preview"></canvas>
			</div>
		</div>
		<p id="crop-help" class="hint">{target === 'text' ? 'Drag the text to place it, pinch to resize and turn it. Arrow keys, + and -, and [ and ] work too.' : canMove ? 'Drag to line it up, pinch to zoom. Arrow keys work too.' : 'Pinch to zoom. This square is what gets printed.'}</p>

		<label class="cap">
			<span class="sr-only">{captionAsked ? 'Your caption, which the prompt asks for' : 'Caption, optional'}</span>
			<input type="text" maxlength="90" enterkeyhint="done" autocomplete="off" placeholder={captionAsked ? 'Type the caption the prompt asks for' : 'Add a caption (optional)'} bind:value={edits.caption} />
		</label>
		{#if blurTest}<p class="hint" role="status">Blur test: this photo will be blurred as if the AI flagged it, and the caption won't print.</p>{/if}

		{#if hasText}
			<div class="seg move" role="radiogroup" aria-label="Drag and pinch move">
				<button type="button" role="radio" aria-checked={target === 'photo'} onclick={() => (target = 'photo')}>Photo</button>
				<button type="button" role="radio" aria-checked={target === 'text'} onclick={() => (target = 'text')}>Text</button>
			</div>
		{/if}

		{#if target === 'text' && hasText}
			<div class="texttools">
				<div class="chips-row" role="radiogroup" aria-label="Font">
					{#each captionFonts as f (f.id)}
						<button type="button" role="radio" class="fchip" aria-checked={(edits.textFont ?? 'bold') === f.id} style="font:{f.css.replace('{px}', '15')}" onclick={() => (edits.textFont = f.id)}>{f.label}</button>
					{/each}
				</div>
				<div class="chips-row" role="radiogroup" aria-label="Text color">
					{#each captionColors as c (c.id)}
						<button type="button" role="radio" class="swatch" aria-checked={(edits.textColor ?? 'white') === c.id} aria-label={c.label} style="background:{c.fill}" onclick={() => (edits.textColor = c.id)}></button>
					{/each}
				</div>
				<label class="tslider"><span>Size</span><input type="range" min="0.4" max="3" step="0.05" bind:value={edits.textScale} aria-valuetext="{(edits.textScale ?? 1).toFixed(1)} times" /></label>
				<label class="tslider"><span>Turn</span><input type="range" min="-180" max="180" step="1" bind:value={edits.textAngle} aria-valuetext="{edits.textAngle ?? 0} degrees" /></label>
			</div>
		{:else}
		<LookStrip bind:value={edits.preset} draw={swatchPhoto} />

		<div class="adjust">
			<div class="seg" role="radiogroup" aria-label="Adjust">
				{#each adjusters as a (a.id)}
					<button type="button" role="radio" aria-checked={adjust === a.id} onclick={() => (adjust = a.id)}>{a.label}</button>
				{/each}
			</div>
			{#if adjust === 'brightness'}
				<input type="range" min="-0.4" max="0.4" step="0.02" bind:value={edits.brightness} aria-label="Brightness" />
			{:else if adjust === 'contrast'}
				<input type="range" min="-0.4" max="0.4" step="0.02" bind:value={edits.contrast} aria-label="Contrast" />
			{:else}
				<input type="range" min="1" max="3" step="0.05" bind:value={edits.zoom} aria-label="Zoom" aria-valuetext="{edits.zoom.toFixed(1)} times" />
			{/if}
		</div>
		{/if}

		{#if error}<p class="err" role="alert">{error}</p>{/if}
		<div class="actions">
			<button class="btn quiet dark" onclick={() => (fromCamera && !cameraNote ? openCamera() : (stage = 'pick'))} disabled={stage === 'posting'}>{fromCamera ? 'Retake' : 'Pick another'}</button>
			<button class="btn post" onclick={post} disabled={stage === 'posting'}>{stage === 'posting' ? 'Posting…' : 'Post photo'}</button>
		</div>
	</div>
{:else}
<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="shoot-title">
	<div class="inner on-card">
		<div class="spread">
			<span class="badge accent">{prompt.difficulty} · {prompt.points} pts</span>
			<button class="btn small quiet" onclick={() => onclose(false)}>Cancel</button>
		</div>
		<h2 class="prompt" id="shoot-title" tabindex="-1" bind:this={titleEl}>{prompt.text}</h2>
		{#if prompt.involvesPeople}<p class="notice">Ask people before you photograph them.</p>{/if}
		{#if prompt.passengersOnly}<p class="notice">Passengers only. Drivers keep their eyes on the road.</p>{/if}
		{#if prompt.pose}<div class="posebox"><PoseFigure id={prompt.pose} size={170} /></div>{/if}
		{#if prompt.place}<PlaceMap place={prompt.place} label={isMystery(prompt) ? placeLabel(prompt) : undefined} />{/if}
		{#if placeNote}<p class="muted small">{placeNote}</p>{/if}
		<div class="stack">
			{#if cameraNote}
				<p class="notice" role="status">{cameraNote}</p>
				<label class="btn block big" onpointerdown={() => armGps(true)}>
					Open camera app
					<input class="sr-only" type="file" accept="image/*" capture="environment" onchange={onFile} />
				</label>
			{:else}
				<button class="btn block big" onclick={openCamera}>Take photo</button>
			{/if}
			<label class="btn block quiet" onpointerdown={() => armGps(false)}>
				Choose from photos
				<input class="sr-only" type="file" accept="image/*" onchange={onFile} />
			</label>
		</div>
		{#if error}<p class="notice" role="alert">{error}</p>{/if}
	</div>
</div>
{/if}

<style>
	.sheet {
		position: fixed;
		inset: 0;
		z-index: 50;
		background: rgba(0, 0, 0, 0.6);
		display: flex;
		align-items: flex-end;
		justify-content: center;
	}
	.inner {
		width: 100%;
		max-width: 640px;
		max-height: 100dvh;
		overflow: auto;
		background: var(--card);
		color: var(--card-ink);
		border-radius: 22px 22px 0 0;
		padding: 16px 16px calc(20px + var(--safe-b));
		display: grid;
		gap: 12px;
	}
	.inner .muted {
		color: var(--card-muted);
	}
	.prompt {
		font-size: 1.5rem;
		line-height: 1.15;
		margin: 0;
	}
	.big {
		min-height: 64px;
		font-size: 1.25rem;
	}
	.review {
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
	}
	.top {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 10px;
	}
	.rprompt {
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
	.review .rprompt:focus,
	.review .rprompt:focus-visible {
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
	.icon {
		width: 44px;
		height: 44px;
		border-radius: 50%;
		border: 0;
		background: #2a2a2e;
		color: #fff;
		display: grid;
		place-items: center;
		cursor: pointer;
	}
	.icon:disabled {
		opacity: 0.5;
	}
	.stage {
		flex: 1 1 auto;
		min-height: 0;
		display: grid;
		place-items: center;
	}
	.crop {
		position: relative;
		touch-action: none;
		cursor: grab;
		border-radius: 6px;
		overflow: hidden;
		background: #222;
	}
	.crop:active {
		cursor: grabbing;
	}
	.preview {
		display: block;
		width: 100%;
		height: 100%;
	}
	.hint {
		flex: none;
		margin: 0;
		text-align: center;
		font-size: 0.8125rem;
		color: #c9c9cf;
	}
	.adjust {
		flex: none;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: 10px;
	}
	.seg {
		display: flex;
		background: #1e1e22;
		border-radius: 999px;
		padding: 2px;
	}
	.seg button {
		min-height: 44px;
		padding: 0 12px;
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: #fff;
		font: inherit;
		font-size: 0.8125rem;
		font-weight: 700;
		cursor: pointer;
	}
	.seg button[aria-checked='true'] {
		background: #fff;
		color: #111;
	}
	.adjust input[type='range'] {
		width: 100%;
		min-height: 44px;
		margin: 0;
		accent-color: var(--accent);
	}
	.err {
		flex: none;
		margin: 0;
		padding: 8px 12px;
		border-radius: 10px;
		background: #3a1d1d;
		color: #ffd9d9;
		font-size: 0.875rem;
	}
	.actions {
		flex: none;
		display: grid;
		grid-template-columns: 1fr 1.6fr;
		gap: 10px;
	}
	.actions .btn {
		min-height: 56px;
		font-size: 1.0625rem;
	}
	.btn.dark {
		background: #2a2a2e;
		color: #fff;
	}
	.review :focus-visible {
		outline: 3px solid #fff;
		outline-offset: 2px;
	}
	.posebox {
		display: grid;
		place-items: center;
		padding: 10px;
		border-radius: var(--radius);
		background: var(--bg2);
	}
	.cap {
		display: block;
		margin: 2px 0 10px;
	}
	.cap input {
		width: 100%;
		min-height: 44px;
		padding: 10px 14px;
		border-radius: 12px;
		border: 1px solid rgba(255, 255, 255, 0.28);
		background: rgba(255, 255, 255, 0.08);
		color: #fff;
		font: inherit;
		font-size: 1rem;
	}
	.cap input::placeholder {
		color: rgba(255, 255, 255, 0.72);
	}
	.cap input:focus-visible {
		outline: 3px solid var(--accent);
		outline-offset: 2px;
	}
	.move {
		margin: 0 0 8px;
	}
	.texttools {
		display: grid;
		gap: 10px;
		margin-bottom: 8px;
	}
	.chips-row {
		display: flex;
		gap: 8px;
		overflow-x: auto;
		padding: 2px;
	}
	.fchip {
		flex: none;
		min-height: 44px;
		padding: 0 14px;
		border-radius: 999px;
		border: 1px solid rgba(255, 255, 255, 0.3);
		background: rgba(255, 255, 255, 0.08);
		color: #fff;
	}
	.fchip[aria-checked='true'] {
		background: #fff;
		color: #111;
	}
	.swatch {
		flex: none;
		width: 44px;
		height: 44px;
		border-radius: 50%;
		border: 2px solid rgba(255, 255, 255, 0.5);
	}
	.swatch[aria-checked='true'] {
		outline: 3px solid #fff;
		outline-offset: 2px;
	}
	.tslider {
		display: grid;
		grid-template-columns: 3.2em 1fr;
		align-items: center;
		gap: 10px;
		color: #fff;
	}
</style>
