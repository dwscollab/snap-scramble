<script lang="ts">
	// Shoot (or pick) -> line up the square and edit with the player's preset -> post.
	// The camera view is square like the print, so what you see is what's kept.
	// GPS starts the moment the camera opens and again at the shutter.
	import type { GamePrompt, PhotoLocation, PresetId } from '$lib/game/types';
	import type { GameSession } from '$lib/game/session.svelte';
	import { canvasToBlob, decodeImage, dims, noEdits, presetInfo, processPhoto, renderSquare, type Decoded, type Edits } from '$lib/photo/process';
	import Viewfinder from './Viewfinder.svelte';
	import PresetPicker from './PresetPicker.svelte';
	import { pickLocation, startFix } from '$lib/photo/location';
	import { enqueue, looksOffline } from '$lib/photo/queue';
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
	let pinchStart: { d: number; zoom: number } | null = null;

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
			pinchStart = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: edits.zoom };
		}
	}
	function onMove(e: PointerEvent) {
		const prev = pointers.get(e.pointerId);
		if (!prev) return;
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (pointers.size === 2 && pinchStart) {
			const [a, b] = [...pointers.values()];
			edits.zoom = Math.max(1, Math.min(3, (pinchStart.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinchStart.d));
		} else if (pointers.size === 1) {
			pan(e.clientX - prev.x, e.clientY - prev.y);
		}
	}
	function onUp(e: PointerEvent) {
		pointers.delete(e.pointerId);
		if (pointers.size < 2) pinchStart = null;
	}
	function onCropKey(e: KeyboardEvent) {
		const step = 0.1;
		const keys: Record<string, () => void> = {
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

	// Redraw the preview when the edits change (pixel work is fast at 480 px).
	$effect(() => {
		if (stage !== 'edit' || !img || !preview) return;
		const e = { ...edits };
		const c = renderSquare(img, e, 480);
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
				processPhoto(img, edits),
				pickLocation({
					file,
					fix,
					fromCamera,
					demo: isMock ? { destination: session.game?.destination ?? null, startedAt: session.game?.startedAt ?? null, durationMin: session.game?.timerMinutes ?? 60 } : null
				})
			]);
			const input = {
				playerId: session.playerId,
				promptId: prompt.id,
				image: processed.image,
				original: processed.original,
				judgeImage: processed.judge,
				preset: edits.preset as PresetId,
				location
			};
			const be = await session.api();
			try {
				await be.submitPhoto(session.gameId, input);
			} catch (err) {
				if (!isMock && looksOffline(err)) {
					await enqueue(session.gameId, input);
				} else throw err;
			}
			onclose(true);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Posting failed. Try again.';
			stage = 'edit';
		}
	}

	const placeNote = $derived(prompt.place ? `Counts only near ${prompt.place.name} (within about ${tuning.destinationRadiusKm} km).` : null);
</script>

<svelte:window onkeydown={onKey} />

<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="shoot-title">
	<div class="inner on-card">
		<div class="spread">
			<span class="badge accent">{prompt.difficulty} · {prompt.points} pts</span>
			<button class="btn small quiet" onclick={() => onclose(false)} disabled={stage === 'posting'}>Cancel</button>
		</div>
		<h2 class="prompt" id="shoot-title" tabindex="-1" bind:this={titleEl}>{prompt.text}</h2>
		{#if prompt.involvesPeople}<p class="notice">Ask people before you photograph them.</p>{/if}
		{#if prompt.passengersOnly}<p class="notice">Passengers only. Drivers keep their eyes on the road.</p>{/if}
		{#if placeNote}<p class="muted small">{placeNote}</p>{/if}

		{#if stage === 'pick'}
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
				<p class="muted small">Prints are square. The camera shows exactly the square that's kept, and you can line up photos from your library before posting.</p>
				<p class="muted small">Your location is saved with the photo for the map. If your phone won't share it, the photo still posts with "location unknown".</p>
			</div>
		{:else if stage === 'live'}
			<Viewfinder caption={prompt.text} bind:preset={edits.preset} onshot={onShot} onunavailable={useCameraApp} />
		{:else}
			<div class="editor">
				<!-- A 2-D drag area with its own arrow-key handling: role="application" is the right fit, and the sliders below do the same job. -->
				<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
				<div
					class="crop"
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
				<p id="crop-help" class="muted small center">This square is exactly what gets printed. {canMove ? 'Drag the photo to line it up, pinch or use Zoom to get closer. Arrow keys work too.' : 'Pinch or use Zoom to get closer.'}</p>
				<PresetPicker bind:value={edits.preset} label="Film look" compact />
				<label class="slider">Brightness <input type="range" min="-0.4" max="0.4" step="0.02" bind:value={edits.brightness} /></label>
				<label class="slider">Contrast <input type="range" min="-0.4" max="0.4" step="0.02" bind:value={edits.contrast} /></label>
				<label class="slider">Zoom <input type="range" min="1" max="3" step="0.05" bind:value={edits.zoom} /></label>
				{#if canMove}
					<label class="slider">Left / right <input type="range" min="-1" max="1" step="0.05" bind:value={edits.offsetX} /></label>
					<label class="slider">Up / down <input type="range" min="-1" max="1" step="0.05" bind:value={edits.offsetY} /></label>
				{/if}
				<div class="row">
					<button class="btn" onclick={post} disabled={stage === 'posting'}>{stage === 'posting' ? 'Posting…' : 'Post photo'}</button>
					<button class="btn quiet" onclick={() => (fromCamera && !cameraNote ? openCamera() : (stage = 'pick'))} disabled={stage === 'posting'}>{fromCamera ? 'Retake' : 'Pick another'}</button>
				</div>
			</div>
		{/if}
		{#if error}<p class="notice" role="alert">{error}</p>{/if}
	</div>
</div>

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
	.editor {
		display: grid;
		gap: 10px;
	}
	.crop {
		width: 100%;
		max-width: 420px;
		justify-self: center;
		background: var(--paper);
		padding: 12px 12px 40px;
		box-shadow: var(--shadow);
		touch-action: none;
		cursor: grab;
	}
	.crop:active {
		cursor: grabbing;
	}
	.preview {
		display: block;
		width: 100%;
		aspect-ratio: 1;
		background: #222;
	}
	.center {
		text-align: center;
		margin: 0;
	}
	.slider {
		display: grid;
		grid-template-columns: minmax(6.5em, auto) minmax(0, 1fr);
		gap: 8px;
		align-items: center;
		font-size: 0.9375rem;
		font-weight: 600;
	}
	input[type='range'] {
		width: 100%;
		accent-color: var(--accent);
		min-height: 44px;
		margin: 0;
	}
</style>
