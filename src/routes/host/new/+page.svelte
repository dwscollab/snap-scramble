<script lang="ts">
	// Host setup: every option has a default, so a host can press Create right away.
	import { goto } from '$app/navigation';
	import { trackGame } from '$lib/analytics';
	import { resolve } from '$app/paths';
	import { onMount, untrack } from 'svelte';
	import PresetPicker from '$lib/components/PresetPicker.svelte';
	import EmailSignIn from '$lib/components/EmailSignIn.svelte';
	import { charactersFor } from '$lib/content/characters';
	import { adultPackFor, defaultPacks, packsFor } from '$lib/content/prompts';
	import { occasions, ratingLabels, tuning } from '$lib/game/config';
	import { buildPromptList, customPrompt, personalDetailIssue, swapPrompt } from '$lib/game/promptlist';
	import { makeId } from '$lib/game/rules';
	import { durationLabel, isRoutePrompt, milesLabel } from '$lib/game/route';
	import { assignWaves } from '$lib/game/waves';
	import { venueName } from '$lib/game/venue';
	import type { GamePrompt, GameSettings, Judging, Occasion, Place, PresetId, Rating, TripRoute } from '$lib/game/types';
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
	let preset = $state<PresetId>('instant');
	let occasion = $state<Occasion>('road_trip');
	let title = $state('');
	let rating = $state<Rating>('family');
	let packs = $state<string[]>(defaultPacks('road_trip'));
	let promptCount = $state(12);
	let timerMinutes = $state<number | null>(null);
	let hostPlays = $state(true);
	let judging = $state<Judging>('ai_votes');
	let characterId = $state('ranger');
	let allNight = $state(false);
	let destination = $state<Place | null>(null);
	let destQuery = $state('');
	let destResults = $state<Place[]>([]);
	// road trip: where you start, optional stops, and the planned drive
	let start = $state<Place | null>(null);
	let startQuery = $state('');
	let startResults = $state<Place[]>([]);
	let stops = $state<Place[]>([]);
	let stopQuery = $state('');
	let stopResults = $state<Place[]>([]);
	let route = $state<TripRoute | null>(null);
	let planning = $state(false);
	let routeNote = $state<string | null>(null);
	// a new start, stop or destination means the old plan no longer fits
	const tripKey = $derived(JSON.stringify([start?.name, stops.map((x) => x.name), destination?.name]));
	$effect(() => {
		void tripKey;
		untrack(() => {
			route = null;
			routeNote = null;
		});
	});

	const ratings = $derived<Rating[]>(ui.afterDark ? ['family', 'teen', '21plus', '18plus'] : ['family', 'teen']);
	const availablePacks = $derived(packsFor(rating, occasion, ui.afterDark));
	const cast = $derived(charactersFor(rating));
	const adult = $derived(rating === '18plus' || rating === '21plus');
	let adultOk = $state(false);

	$effect(() => ui.setOccasion(occasion));

	function pickOccasion(o: Occasion) {
		occasion = o;
		packs = defaultPacks(o).filter((id) => packsFor(rating, o, ui.afterDark).some((p) => p.id === id));
		const adultPack = adultPackFor(rating, o);
		if (adultPack && packsFor(rating, o, ui.afterDark).some((p) => p.id === adultPack)) packs = [adultPack];
		if (o === 'night_out') promptCount = 8;
		if (o !== 'night_out' && o !== 'party') allNight = false;
		if (o !== 'road_trip') {
			destination = null;
			destResults = [];
		}
	}
	function pickRating(r: Rating) {
		rating = r;
		adultOk = false;
		const allowed = packsFor(r, occasion, ui.afterDark).map((p) => p.id);
		// Adult tiers start with just their own pack, so the list isn't watered down
		// by family prompts. Hosts can still add other packs.
		const adultPack = adultPackFor(r, occasion);
		if (adultPack && allowed.includes(adultPack)) packs = [adultPack];
		else packs = packs.filter((p) => allowed.includes(p) && !['bar', 'houseparty', 'afterdark'].includes(p));
		if (!packs.length) packs = (r === 'family' || r === 'teen' ? defaultPacks(occasion) : allowed).filter((id) => allowed.includes(id)).slice(0, 2);
		if (!packs.length) packs = allowed.slice(0, 2);
		// adult tiers default to their own host character (the bartender for 21+, the late-night host for 18+)
		const own = charactersFor(r).find((c) => c.tier === r);
		if (own && (r === '21plus' || r === '18plus')) characterId = own.id;
		else if (!charactersFor(r).some((c) => c.id === characterId)) characterId = charactersFor(r)[0].id;
	}
	function setAllNight(on: boolean) {
		allNight = on;
		if (on) {
			timerMinutes = null;
			promptCount = tuning.allNight.promptCounts[1];
		} else promptCount = occasion === 'night_out' ? 8 : 12;
	}
	function togglePack(id: string) {
		packs = packs.includes(id) ? packs.filter((p) => p !== id) : [...packs, id];
	}

	async function searchDest(e: SubmitEvent) {
		e.preventDefault();
		destResults = await geo.search(destQuery);
		if (destResults.length === 1 && services.geo === 'mock') destination = destResults[0];
	}

	async function searchPlace(e: SubmitEvent, role: 'start' | 'stop') {
		e.preventDefault();
		const q = role === 'start' ? startQuery : stopQuery;
		const found = await geo.search(q, role);
		if (role === 'start') {
			startResults = found;
			if (found.length === 1 && services.geo === 'mock') start = found[0];
		} else {
			stopResults = found;
			if (found.length === 1 && services.geo === 'mock') addStop(found[0]);
		}
	}
	function addStop(p: Place) {
		if (stops.length >= 3 || stops.some((x) => x.name === p.name)) return;
		stops = [...stops, p];
		stopQuery = '';
		stopResults = [];
	}
	async function planDrive() {
		if (!start || !destination) return;
		planning = true;
		routeNote = null;
		const planned = await geo.route($state.snapshot(start), $state.snapshot(destination), $state.snapshot(stops));
		planning = false;
		route = planned;
		if (!planned) routeNote = `The route couldn't be planned. ${geo.routeError ?? 'Try again in a minute.'} The hunt still works with car classics and prompts where you're headed.`;
		else if (!planned.spots.length) routeNote = 'No towns or landmarks turned up along this drive, so the prompts stay car classics and destination ones.';
	}
	function removeSpot(name: string) {
		if (!route) return;
		route = { ...route, spots: route.spots.filter((x) => x.name !== name) };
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
		route: occasion === 'road_trip' ? route : null,
		allNight: (occasion === 'night_out' || occasion === 'party') && allNight,
		afterDark: ui.afterDark
	});

	// --- prompt list: library list updates as settings change; AI is a button ---
	let prompts = $state<GamePrompt[]>([]);
	let draftSource = $state<'library' | 'ai'>('library');
	let drafting = $state(false);
	let custom = $state('');
	const shown = $derived(allNight ? assignWaves(prompts) : prompts);
	let customError = $state<string | null>(null);

	// Rebuild only when something that changes which prompts fit changes (keeps swaps and custom prompts otherwise).
	const listKey = $derived(JSON.stringify([occasion, rating, packs, promptCount, destination?.name ?? null, route?.spots.map((x) => x.name) ?? null]));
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
			const list = $state.snapshot(prompts) as GamePrompt[];
			const res = await be.createGame($state.snapshot(settings) as GameSettings, settings.allNight ? assignWaves(list) : list, { nickname, preset });
			me.set(res.gameId, res.playerId);
			trackGame('game_created', settings);
			goto(resolve('/game/[id]', { id: res.gameId }));
		} catch (e) {
			createError = e instanceof Error ? e.message : 'Could not create the game';
			creating = false;
		}
	}
</script>

<svelte:head><title>Set up a hunt · Snap Scramble</title></svelte:head>

<main class="wrap stack">
	<a class="textlink" href={resolve('/')}>Back to start</a>
	<h1>Set up a hunt</h1>

	{#if services.backend === 'supabase' && signedIn === false}
		<EmailSignIn why="Hosts sign in with their email once, and this phone stays signed in for 30 days so you can host as many games as you like. Players join as guests." onsignedin={() => (signedIn = true)} />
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
				<form class="stack" onsubmit={(e) => searchPlace(e, 'start')}>
					<label class="field"><span>Starting from</span>
						<input type="search" placeholder="Home, a town or an address" bind:value={startQuery} />
					</label>
					<button class="btn small quiet" type="submit">Find start</button>
				</form>
				{#if startResults.length > 1 || (services.geo !== 'mock' && startResults.length)}
					<div class="chips">
						{#each startResults as d (d.placeId ?? d.name)}
							<button class="chip" aria-pressed={start?.name === d.name} onclick={() => (start = d)}>{d.name}</button>
						{/each}
					</div>
				{/if}
				{#if start}<p class="small">Start: <strong>{start.name}</strong> <button class="btn small quiet" onclick={() => (start = null)} aria-label="Clear the start">Clear</button></p>{/if}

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
				{#if destination}<p class="small">Destination: <strong>{destination.name}</strong> <button class="btn small quiet" onclick={() => (destination = null)} aria-label="Clear the destination">Clear</button></p>{/if}

				{#if stops.length < 3}
					<form class="stack" onsubmit={(e) => searchPlace(e, 'stop')}>
						<label class="field"><span>Stops on the way (optional, up to 3)</span>
							<input type="search" placeholder="Lunch spot, a friend's town" bind:value={stopQuery} />
						</label>
						<button class="btn small quiet" type="submit" disabled={!stopQuery.trim()}>Add stop</button>
					</form>
				{/if}
				{#if stopResults.length > 1 || (services.geo !== 'mock' && stopResults.length)}
					<div class="chips">
						{#each stopResults as d (d.placeId ?? d.name)}
							<button class="chip" onclick={() => addStop(d)}>Add {d.name}</button>
						{/each}
					</div>
				{/if}
				{#if stops.length}
					<ul class="plain small">
						{#each stops as st (st.name)}
							<li>Stop: <strong>{st.name}</strong> <button class="btn small quiet" onclick={() => (stops = stops.filter((x) => x.name !== st.name))} aria-label="Remove the stop {st.name}">Remove</button></li>
						{/each}
					</ul>
				{/if}

				<div class="stack route">
					<button class="btn small" onclick={planDrive} disabled={!start || !destination || planning}>
						{planning ? 'Planning the drive…' : route ? 'Plan the drive again' : 'Plan the drive'}
					</button>
					{#if !start || !destination}<p class="muted small">Add where you start and where you're headed to get prompts at towns and landmarks along the way. They open as you get close.</p>{/if}
					{#if route}
						<p class="small" role="status">
							About {milesLabel(route.distanceKm)}, {durationLabel(route.durationMin)}.
							{route.spots.length ? `${route.spots.length} ${route.spots.length === 1 ? 'place' : 'places'} along the way for prompts.` : ''}
							{route.source === 'demo' ? 'This is a pretend drive with made-up places for the demo.' : ''}
						</p>
						{#if route.spots.length}
							<ol class="spots small" aria-label="Places along the drive">
								{#each route.spots as sp (sp.name)}
									<li>
										<span><strong>{sp.name}</strong> · {sp.kind}, {milesLabel(sp.alongKm)} in</span>
										<button class="btn small quiet" onclick={() => removeSpot(sp.name)} aria-label="Skip {sp.name}">Skip</button>
									</li>
								{/each}
							</ol>
						{/if}
					{/if}
					{#if routeNote}<p class="notice" role="status">{routeNote}</p>{/if}
				</div>
			{:else if occasion === 'night_out' || occasion === 'party'}
				<form class="stack" onsubmit={searchDest}>
					<label class="field"><span>{occasion === 'night_out' ? 'Where are you going? (a bar, venue or neighborhood)' : 'Where is the party? (optional)'}</span>
						<input type="search" placeholder={occasion === 'night_out' ? 'Bar name or neighborhood' : 'Venue, house or neighborhood'} bind:value={destQuery} />
					</label>
					<button class="btn small quiet" type="submit">Find it</button>
				</form>
				{#if destResults.length > 1 || (services.geo !== 'mock' && destResults.length)}
					<div class="chips">
						{#each destResults as d (d.placeId ?? d.name)}
							<button class="chip" aria-pressed={destination?.name === d.name} onclick={() => (destination = d)}>{d.name}{d.area ? `, ${d.area}` : ''}</button>
						{/each}
					</div>
				{/if}
				{#if destination}
					<p class="small">Tonight: <strong>{destination.name}</strong>{destination.kind ? ` (${destination.kind.toLowerCase()})` : ''} <button class="btn small quiet" onclick={() => (destination = null)} aria-label="Clear the place">Clear</button></p>
					<p class="muted small">A few prompts will be set at {venueName(destination.name)}: its sign, walls, menu and staff.</p>
				{/if}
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
					<button class="chip" aria-pressed={packs.includes(p.id)} onclick={() => togglePack(p.id)} aria-describedby="pack-{p.id}">{p.name}<span class="sr-only" id="pack-{p.id}">{p.blurb}</span></button>
				{/each}
			</div>
		</section>

		<section class="panel stack">
			<h2>How it plays</h2>
			{#if occasion === 'night_out' || occasion === 'party'}
				<label class="check">
					<input type="checkbox" checked={allNight} onchange={(e) => setAllNight(e.currentTarget.checked)} />
					<span>All night: {tuning.allNight.firstWave} prompts to start, then {tuning.allNight.waveSize} new ones every {tuning.allNight.waveMinutes} minutes, and the last wave counts double</span>
				</label>
			{/if}
			<div class="field"><span>Prompts</span>
				<div class="chips">{#each allNight ? tuning.allNight.promptCounts : tuning.promptCounts as n (n)}<button class="chip" aria-pressed={promptCount === n} onclick={() => (promptCount = n)}>{n}</button>{/each}</div>
			</div>
			<div class="field"><span>Timer</span>
				{#if allNight}
					<p class="muted small">No timer: the host ends it when the night ends.</p>
				{:else}
					<div class="chips">{#each tuning.timerChoices as t (String(t))}<button class="chip" aria-pressed={timerMinutes === t} onclick={() => (timerMinutes = t)}>{t ? `${t} min` : 'No timer'}</button>{/each}</div>
				{/if}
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
				{#each shown as p (p.id)}
					<li>
						<span class="ptext">{p.text}{#if isRoutePrompt(p)}<span class="badge">on the drive, opens near {p.place?.name}</span>{:else if p.place}<span class="badge">near {p.place.name}</span>{/if}{#if p.placeholder}<span class="badge">placeholder</span>{/if}{#if p.lastCall}<span class="badge">last call, double</span>{:else if (p.wave ?? 0) > 0}<span class="badge">wave {(p.wave ?? 0) + 1}</span>{/if}</span>
						<span class="pmeta">{p.points}</span>
						<button class="btn small quiet" onclick={() => swap(p.id)} aria-label="Swap {p.text}">Swap</button>
						<button class="btn small quiet" onclick={() => remove(p.id)} aria-label="Remove {p.text}"><span aria-hidden="true">✕</span></button>
					</li>
				{/each}
			</ol>
			<form class="row nowrap" onsubmit={addCustom}>
				<input type="text" maxlength="100" placeholder="Write your own prompt" aria-label="Write your own prompt" bind:value={custom} />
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
		font-size: 0.875rem;
	}
	.plain {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: 4px;
	}
	.route {
		border-top: 1px solid color-mix(in srgb, var(--card-ink) 12%, transparent);
		padding-top: 12px;
	}
	.spots {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: 4px;
	}
	.spots li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 8px;
		align-items: center;
	}
	.nowrap {
		flex-wrap: nowrap;
	}
	.big {
		min-height: 60px;
		font-size: 1.1875rem;
	}
	.sticky {
		padding-bottom: var(--safe-b);
	}
</style>
