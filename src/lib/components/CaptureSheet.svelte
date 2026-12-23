<script lang="ts">
	// Shoot (or pick) -> edit with the player's preset -> post.
	// GPS starts the moment the shutter button is pressed, so the fix matches the shot.
	import type { GamePrompt, PhotoLocation, PresetId } from '$lib/game/types';
	import type { GameSession } from '$lib/game/session.svelte';
	import { decodeImage, noEdits, presets, processPhoto, renderSquare, type Decoded, type Edits } from '$lib/photo/process';
	import { pickLocation, startFix } from '$lib/photo/location';
	import { enqueue, looksOffline } from '$lib/photo/queue';
	import { isMock } from '$lib/services/env';
	import { tuning } from '$lib/game/config';
	import { untrack } from 'svelte';

	let { session, prompt, onclose }: { session: GameSession; prompt: GamePrompt; onclose: (posted: boolean) => void } = $props();

	let stage = $state<'pick' | 'edit' | 'posting'>('pick');
	let file = $state<File | null>(null);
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

	async function onFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		input.value = '';
		if (!f) return;
		file = f;
		try {
			img = await decodeImage(f);
			edits = noEdits(session.player?.preset ?? 'none');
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
				<label class="btn block big" onpointerdown={() => armGps(true)}>
					Take photo
					<input class="sr-only" type="file" accept="image/*" capture="environment" onchange={onFile} />
				</label>
				<label class="btn block quiet" onpointerdown={() => armGps(false)}>
					Choose from photos
					<input class="sr-only" type="file" accept="image/*" onchange={onFile} />
				</label>
				<p class="muted small">Your location is saved with the photo for the map. If your phone won't share it, the photo still posts with "location unknown".</p>
			</div>
		{:else}
			<div class="editor">
				<canvas bind:this={preview} class="preview" aria-label="Preview of your photo with the {presets.find((x) => x.id === edits.preset)?.label} look"></canvas>
				<div class="chips" role="radiogroup" aria-label="Look">
					{#each presets as p (p.id)}
						<button class="chip" role="radio" aria-checked={edits.preset === p.id} onclick={() => (edits.preset = p.id)}>{p.label}</button>
					{/each}
				</div>
				<label class="slider">Brightness <input type="range" min="-0.4" max="0.4" step="0.02" bind:value={edits.brightness} /></label>
				<label class="slider">Contrast <input type="range" min="-0.4" max="0.4" step="0.02" bind:value={edits.contrast} /></label>
				<label class="slider">Zoom <input type="range" min="1" max="3" step="0.05" bind:value={edits.zoom} /></label>
				{#if edits.zoom > 1}
					<label class="slider">Left / right <input type="range" min="-1" max="1" step="0.05" bind:value={edits.offsetX} /></label>
					<label class="slider">Up / down <input type="range" min="-1" max="1" step="0.05" bind:value={edits.offsetY} /></label>
				{/if}
				<div class="row">
					<button class="btn" onclick={post} disabled={stage === 'posting'}>{stage === 'posting' ? 'Posting…' : 'Post photo'}</button>
					<button class="btn quiet" onclick={() => (stage = 'pick')} disabled={stage === 'posting'}>Retake</button>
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
	.preview {
		width: 100%;
		max-width: 420px;
		aspect-ratio: 1;
		justify-self: center;
		background: #222;
		border: 12px solid var(--paper);
		border-bottom-width: 40px;
		box-shadow: var(--shadow);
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
