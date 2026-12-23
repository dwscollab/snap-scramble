<script lang="ts">
	// Host setup: every option has a default, so a host can press Create right away.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, untrack } from 'svelte';
	import PresetPicker from '$lib/components/PresetPicker.svelte';
	import EmailSignIn from '$lib/components/EmailSignIn.svelte';
	import { charactersFor } from '$lib/content/characters';
	import { defaultPacks, packsFor } from '$lib/content/prompts';
	import { occasions, ratingLabels, tuning } from '$lib/game/config';
	import { buildPromptList, customPrompt, personalDetailIssue, swapPrompt } from '$lib/game/promptlist';
	import { makeId } from '$lib/game/rules';
	import type { GamePrompt, GameSettings, Judging, Occasion, Place, PresetId, Rating } from '$lib/game/types';
	import { ai } from '$lib/services/ai';
	import { backend, me } from '$lib/services/backend';
	import { services } from '$lib/services/env';
	import { geo } from '$lib/services/geo';
	import { ui } from '$lib/ui/theme.svelte';

	// --- host sign-in (Supabase only; mock mode is always signed in on this phone) ---
	let signedIn = $state<boolean | null>(null);
	onMount(async () => {
		signedIn = !!(await (await backend()).hostSession());
	});

	// --- settings ---
	let nickname = $state('');
	let preset = $state<PresetId>('warm');
	let occasion = $state<Occasion>('road_trip');
	let title = $state('');
	let rating = $state<Rating>('family');
	let packs = $state<string[]>(defaultPacks('road_trip'));
	let promptCount = $state(12);
	let timerMinutes = $state<number | null>(null);
	let hostPlays = $state(true);
	let judging = $state<Judging>('ai_votes');
	let characterId = $state('ranger');
	let destination = $state<Place | null>(null);
	let destQuery = $state('');
	let destResults = $state<Place[]>([]);

	const ratings = $derived<Rating[]>(ui.afterDark ? ['family', 'teen', '21plus', '18plus'] : ['family', 'teen']);
	const availablePacks = $derived(packsFor(rating, occasion, ui.afterDark));
	const cast = $derived(charactersFor(rating));
	const adult = $derived(rating === '18plus' || rating === '21plus');
	let adultOk = $state(false);

	$effect(() => ui.setOccasion(occasion));

	function pickOccasion(o: Occasion) {
		occasion = o;
		packs = defaultPacks(o).filter((id) => packsFor(rating, o, ui.afterDark).some((p) => p.id === id));
		if (o === 'night_out') promptCount = 8;
	}
	function pickRating(r: Rating) {
		rating = r;
		adultOk = false;
		const allowed = packsFor(r, occasion, ui.afterDark).map((p) => p.id);
		packs = packs.filter((p) => allowed.includes(p));
		if (r === '21plus' && !packs.includes('bar') && allowed.includes('bar')) packs = [...packs, 'bar'];
		if (r === '18plus' && allowed.includes('afterdark') && !packs.includes('afterdark')) packs = [...packs, 'afterdark'];
		if (!packs.length) packs = allowed.slice(0, 2);
		if (!charactersFor(r).some((c) => c.id === characterId)) characterId = charactersFor(r)[0].id;
	}
	function togglePack(id: string) {
		packs = packs.includes(id) ? packs.filter((p) => p !== id) : [...packs, id];
	}

	async function searchDest(e: SubmitEvent) {
		e.preventDefault();
		destResults = await geo.search(destQuery);
		if (destResults.length === 1 && services.geo === 'mock') destination = destResults[0];
	}

	const settings = $derived<GameSettings>({
		title: title.trim() || (occasions.find((o) => o.id === occasion)?.label ?? 'Snap Scramble'),
		occasion,
		rating,
		packs,
		promptCount,
		timerMinutes,
		hostPlays,
		judging,
		characterId,
		destination,
		afterDark: ui.afterDark
	});

	// --- prompt list: library list updates as settings change; AI is a button ---
	let prompts = $state<GamePrompt[]>([]);
	let draftSource = $state<'library' | 'ai'>('library');
	let drafting = $state(false);
	let custom = $state('');
	let customError = $state<string | null>(null);

	// Rebuild only when something that changes which prompts fit changes (keeps swaps and custom prompts otherwise).
	const listKey = $derived(JSON.stringify([occasion, rating, packs, promptCount, destination?.name ?? null]));
	$effect(() => {
		void listKey;
		untrack(() => {
			prompts = buildPromptList($state.snapshot(settings) as GameSettings);
			draftSource = 'library';
		});
	});

	async function draftWithAi() {
		drafting = true;
		const res = await ai.draftPrompts($state.snapshot(settings) as GameSettings);
		prompts = res.prompts;
		draftSource = res.source;
		drafting = false;
	}
	function swap(id: string) {
		prompts = swapPrompt(settings, prompts, id);
	}
	function remove(id: string) {
		prompts = prompts.filter((p) => p.id !== id);
	}
	function addCustom(e: SubmitEvent) {
		e.preventDefault();
		customError = personalDetailIssue(custom);
		if (customError || !custom.trim()) return;
		prompts = [...prompts, customPrompt(custom, settings, makeId('host-'))];
		custom = '';
	}

	let creating = $state(false);
	let createError = $state<string | null>(null);
	const canCreate = $derived(!!nickname.trim() && prompts.length > 0 && (!adult || adultOk) && packs.length > 0);

	async function create() {
		creating = true;
		createError = null;
		try {
			const be = await backend();
			const res = await be.createGame($state.snapshot(settings) as GameSettings, $state.snapshot(prompts) as GamePrompt[], { nickname, preset });
			me.set(res.gameId, res.playerId);
			goto(resolve('/game/[id]', { id: res.gameId }));
		} catch (e) {
			createError = e instanceof Error ? e.message : 'Could not create the game';
			creating = false;
		}
	}
</script>

<main class="wrap stack">
	<a class="back small" href={resolve('/')}>Back</a>
	<h1>Set up a hunt</h1>

	{#if services.backend === 'supabase' && signedIn === false}
		<EmailSignIn why="Hosts sign in with an email code. Players join as guests." onsignedin={() => (signedIn = true)} />
	{:else if signedIn !== null}
		<section class="panel stack">
			<label class="field"><span>Your nickname</span><input type="text" maxlength="20" autocomplete="nickname" placeholder="Captain" bind:value={nickname} /></label>
			<div class="field"><span>Your photo look</span><PresetPicker bind:value={preset} /></div>
		</section>

		<section class="panel stack">
			<h2>What's the occasion?</h2>
			<div class="chips">
				{#each occasions as o (o.id)}
					<button class="chip" aria-pressed={occasion === o.id} disabled={!o.available} onclick={() => pickOccasion(o.id)}>{o.label}{o.available ? '' : ' (soon)'}</button>
				{/each}
			</div>
			<p class="muted small">{occasions.find((o) => o.id === occasion)?.blurb}</p>
			<label class="field"><span>Name this hunt</span><input type="text" maxlength="60" placeholder={settings.title} bind:value={title} /></label>
			{#if occasion === 'road_trip'}
				<form class="stack" onsubmit={searchDest}>
					<label class="field"><span>Where are you headed? (place prompts count near there)</span>
						<input type="search" placeholder="Arena, stadium or town" bind:value={destQuery} />
					</label>
					<button class="btn small quiet" type="submit">Find it</button>
				</form>
				{#if destResults.length > 1 || (services.geo !== 'mock' && destResults.length)}
					<div class="chips">
						{#each destResults as d (d.placeId ?? d.name)}
							<button class="chip" aria-pressed={destination?.name === d.name} onclick={() => (destination = d)}>{d.name}</button>
						{/each}
					</div>
				{/if}
				{#if destination}<p class="small">Destination: <strong>{destination.name}</strong> <button class="btn small quiet" onclick={() => (destination = null)}>Clear</button></p>{/if}
			{/if}
		</section>

		<section class="panel stack">
			<h2>Rating and categories</h2>
			<div class="chips">
				{#each ratings as r (r)}
					<button class="chip" aria-pressed={rating === r} onclick={() => pickRating(r)}>{ratingLabels[r]}</button>
				{/each}
			</div>
			{#if adult}
				<label class="check">
					<input type="checkbox" bind:checked={adultOk} />
					<span>I'm {rating === '21plus' ? '21' : '18'} or older and this game is for adults only. Every player will confirm their own age and that all photos are shared with everyone in the game.</span>
				</label>
			{/if}
			<div class="chips">
				{#each availablePacks as p (p.id)}
					<button class="chip" aria-pressed={packs.includes(p.id)} onclick={() => togglePack(p.id)} title={p.blurb}>{p.name}</button>
				{/each}
			</div>
		</section>

		<section class="panel stack">
			<h2>How it plays</h2>
			<div class="field"><span>Prompts</span>
				<div class="chips">{#each tuning.promptCounts as n (n)}<button class="chip" aria-pressed={promptCount === n} onclick={() => (promptCount = n)}>{n}</button>{/each}</div>
			</div>
			<div class="field"><span>Timer</span>
				<div class="chips">{#each tuning.timerChoices as t (String(t))}<button class="chip" aria-pressed={timerMinutes === t} onclick={() => (timerMinutes = t)}>{t ? `${t} min` : 'No timer'}</button>{/each}</div>
			</div>
			<div class="field"><span>Judging</span>
				<div class="chips">
					<button class="chip" aria-pressed={judging === 'ai_votes'} onclick={() => (judging = 'ai_votes')}>AI, then votes if unsure</button>
					<button class="chip" aria-pressed={judging === 'votes'} onclick={() => (judging = 'votes')}>Vote on every photo</button>
					<button class="chip" aria-pressed={judging === 'ai_only'} onclick={() => (judging = 'ai_only')}>AI only</button>
				</div>
			</div>
			<label class="check"><input type="checkbox" bind:checked={hostPlays} /><span>I'm playing too (off: I just run the game and make the calls)</span></label>
			<div class="field"><span>Host character</span>
				<div class="chips">{#each cast as c (c.id)}<button class="chip" aria-pressed={characterId === c.id} onclick={() => (characterId = c.id)}>{c.name}</button>{/each}</div>
				<p class="muted small">{cast.find((c) => c.id === characterId)?.role}</p>
			</div>
		</section>

		<section class="panel stack">
			<div class="spread">
				<h2>Prompts ({prompts.length})</h2>
				<button class="btn small quiet" onclick={draftWithAi} disabled={drafting}>{drafting ? 'Drafting…' : services.ai === 'server' ? 'Fresh ideas from AI' : 'Shuffle'}</button>
			</div>
			{#if draftSource === 'ai'}<p class="muted small">Some of these are new AI prompts.</p>{/if}
			<ol class="plist">
				{#each prompts as p (p.id)}
					<li>
						<span class="ptext">{p.text}{#if p.place}<span class="badge">near {p.place.name}</span>{/if}{#if p.placeholder}<span class="badge">placeholder</span>{/if}</span>
						<span class="pmeta">{p.points}</span>
						<button class="btn small quiet" onclick={() => swap(p.id)} aria-label="Swap {p.text}">Swap</button>
						<button class="btn small quiet" onclick={() => remove(p.id)} aria-label="Remove {p.text}">✕</button>
					</li>
				{/each}
			</ol>
			<form class="row nowrap" onsubmit={addCustom}>
				<input type="text" maxlength="100" placeholder="Write your own prompt" bind:value={custom} />
				<button class="btn small" type="submit" disabled={!custom.trim()}>Add</button>
			</form>
			{#if customError}<p class="notice" role="alert">{customError}</p>{/if}
		</section>

		{#if createError}<p class="notice" role="alert">{createError}</p>{/if}
		<div class="sticky">
			<button class="btn block big" onclick={create} disabled={!canCreate || creating}>
				{creating ? 'Creating…' : !nickname.trim() ? 'Add your nickname to continue' : adult && !adultOk ? 'Confirm the adult game first' : 'Create game'}
			</button>
		</div>
	{/if}
</main>

<style>
	.back {
		color: var(--muted);
	}
	.check {
		display: flex;
		gap: 10px;
		align-items: flex-start;
		font-size: 15px;
	}
	.check input {
		width: 24px;
		height: 24px;
		flex: none;
		accent-color: var(--accent);
	}
	.plist {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: 6px;
	}
	.plist li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto auto;
		gap: 6px;
		align-items: center;
		padding: 6px 0;
		border-bottom: 1px solid color-mix(in srgb, var(--card-ink) 10%, transparent);
	}
	.ptext .badge {
		margin-left: 6px;
	}
	.pmeta {
		font-weight: 700;
		color: var(--card-muted);
		font-size: 14px;
	}
	.nowrap {
		flex-wrap: nowrap;
	}
	.big {
		min-height: 60px;
		font-size: 19px;
	}
	.sticky {
		position: sticky;
		bottom: calc(10px + var(--safe-b));
	}
</style>
