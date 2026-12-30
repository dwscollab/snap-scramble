<script lang="ts">
	// Host setup: every option has a default, so a host can press Create right away.
	import { goto } from '$app/navigation';
	import { isMystery, placeLabel } from '$lib/game/mystery';
	import { trackGame } from '$lib/analytics';
	import { resolve } from '$app/paths';
	import { onMount, untrack } from 'svelte';
	import PresetPicker from '$lib/components/PresetPicker.svelte';
	import EmailSignIn from '$lib/components/EmailSignIn.svelte';
	import { charactersFor, defaultCharacterFor } from '$lib/content/characters';
	import { adultPackFor, defaultPacks, library, packsFor } from '$lib/content/prompts';
	import { occasions, ratingLabels, tuning } from '$lib/game/config';
	import { buildPromptList, customPrompt, personalDetailIssue, playersFor, swapPrompt } from '$lib/game/promptlist';
	import { distanceKm, makeId } from '$lib/game/rules';
	import { durationLabel, isRoutePrompt, milesLabel } from '$lib/game/route';
	import { assignBatches, assignDrops, assignWaves, defaultWeekend, scheduleProblem } from '$lib/game/waves';
	import type { GamePrompt, GameSettings, Judging, Occasion, Place, PresetId, Prompt, Rating, SoloPlace, TripRoute } from '$lib/game/types';
	import { startFix } from '$lib/photo/location';
	import { soloActivity } from '$lib/game/solo';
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
	let allowTeams = $state(false);
	type Who = 'two' | 'small' | 'group';
	let players = $state<Who | undefined>(undefined);
	let whoPicked = $state(false);
	let about = $state('');
	// a name like "date nite" means two people, until the host picks otherwise
	const who = $derived<Who | undefined>(whoPicked ? players : (playersFor({ players: undefined, title }) ?? players));
	let judging = $state<Judging>('ai_votes');
	let characterId = $state(defaultCharacterFor('family', 'road_trip'));
	/** Once the host picks a character, setup stops choosing one for them. */
	let hostPicked = $state(false);
	let allNight = $state(false);
	// timed drops: a few prompts at a time with a countdown; the first good photo in a drop earns a bonus
	let dropsOn = $state(false);
	let dropSize = $state(3);
	let dropMinutes = $state(15);
	// weekend apart: when the Saturday and Sunday batches open and when it ends (local time)
	const startWeekend = defaultWeekend();
	let satAt = $state(toLocalInput(startWeekend.batchAt[0]));
	let sunAt = $state(toLocalInput(startWeekend.batchAt[1]));
	let endAt = $state(toLocalInput(startWeekend.endAt));
	let perBatch = $state(tuning.weekend.perBatch[1]);
	function toLocalInput(ms: number): string {
		const d = new Date(ms);
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
	}
	const dayPart = (ms: number) => {
		const d = new Date(ms);
		const h = d.getHours();
		return `${d.toLocaleDateString(undefined, { weekday: 'long' })} ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}`;
	};
	const schedule = $derived.by(() => {
		const batchAt = [new Date(satAt).getTime(), new Date(sunAt).getTime()];
		return { batchAt, labels: batchAt.map((t) => (Number.isFinite(t) ? dayPart(t) : 'next')), endAt: new Date(endAt).getTime() };
	});
	const weekendIssue = $derived(occasion === 'weekend' ? scheduleProblem(schedule) : null);
	const isWeekend = $derived(occasion === 'weekend');
	// Pride pack: LGBTQ+ spots near the venue or your location
	let prideSpots = $state<Place[]>([]);
	let prideNote = $state<string | null>(null);
	let findingPride = $state(false);
	async function findPrideSpots() {
		prideNote = null;
		findingPride = true;
		let near: { lat: number; lng: number } | null = destination ?? exploreCenter ?? null;
		if (!near && services.geo === 'mock') near = { lat: 37.3327, lng: -121.901 };
		if (!near) {
			const fix = await startFix(12000);
			near = fix ? { lat: fix.lat, lng: fix.lng } : null;
		}
		const found = near ? await geo.pride(near) : [];
		findingPride = false;
		prideSpots = found.slice(0, 3);
		// what each spot is like, for prompts that fit it
		const withVibe = await Promise.all(prideSpots.map(async (sp) => ({ ...sp, vibe: sp.vibe ?? (await geo.details(sp.placeId)) ?? undefined })));
		if (prideSpots.every((sp, i) => sp.name === withVibe[i].name)) prideSpots = withVibe;
		prideNote = !near ? 'Your location is off. Pick a venue above, then try again.' : found.length ? null : 'No LGBTQ+ spots turned up nearby on Google.';
	}
	// solo explorer: where you start, how far you'll go, and the real places found there
	const isSolo = $derived(occasion === 'solo');
	// what you're out to do, read from the game name ("Mountain biking at the state park")
	const activity = $derived(soloActivity(title));
	let lastActivity = 'general';
	$effect(() => {
		const id = activity.id;
		untrack(() => {
			if (id !== lastActivity && exploreCenter && isSolo) void findPlaces();
			lastActivity = id;
		});
	});
	// 21+ solo outings can include bars and clubs, so look again when that changes
	let lastNightlife = false;
	$effect(() => {
		const on = rating === '21plus';
		untrack(() => {
			if (on !== lastNightlife && exploreCenter && isSolo) void findPlaces();
			lastNightlife = on;
		});
	});
	let exploreCenter = $state<Place | null>(null);
	let exploreQuery = $state('');
	let exploreResults = $state<Place[]>([]);
	let radiusKm = $state(tuning.solo.radiusChoices[0]);
	let explorePlaces = $state<SoloPlace[]>([]);
	let finding = $state(false);
	let exploreNote = $state<string | null>(null);
	const radiusLabel = (km: number) => (km < 2 ? 'About 1 mile' : km < 5 ? 'About 2 miles' : 'About 5 miles, driving');
	async function useMyLocation() {
		exploreNote = null;
		if (services.geo === 'mock') {
			exploreCenter = { name: 'Your location (demo)', lat: 37.3327, lng: -121.901, radiusKm: 1 };
		} else {
			finding = true;
			const fix = await startFix(12000);
			finding = false;
			if (!fix) {
				exploreNote = 'Your location is off or unavailable. Search for a place instead.';
				return;
			}
			exploreCenter = { name: (await geo.reverse(fix.lat, fix.lng)) ?? 'Your location', lat: fix.lat, lng: fix.lng, radiusKm: 1 };
		}
		await findPlaces();
	}
	async function searchExplore(e: SubmitEvent) {
		e.preventDefault();
		exploreResults = await geo.search(exploreQuery);
		if (exploreResults.length === 1) await pickExplore(exploreResults[0]);
	}
	async function pickExplore(p: Place) {
		exploreCenter = p;
		exploreResults = [];
		await findPlaces();
	}
	async function findPlaces() {
		if (!exploreCenter) return;
		finding = true;
		exploreNote = null;
		explorePlaces = await geo.nearby(exploreCenter, radiusKm, activity.id, rating === '21plus');
		finding = false;
		if (!explorePlaces.length) exploreNote = 'No places turned up here. Try a wider distance or another spot.';
		else if (explorePlaces.length < promptCount) exploreNote = `Found ${explorePlaces.length} places. The rest of the list comes from prompts that work anywhere.`;
	}
	function pickRadius(km: number) {
		radiusKm = km;
		if (exploreCenter) void findPlaces();
	}
	let destination = $state<Place | null>(null);
	// a night out or party at a picked place: look up what kind of place it is, so prompts fit it
	$effect(() => {
		const d = destination;
		if (!d?.placeId || d.vibe || (occasion !== 'night_out' && occasion !== 'party')) return;
		void geo.details(d.placeId).then((vibe) => {
			if (vibe && destination && destination.placeId === d.placeId) destination = { ...destination, vibe };
		});
	});
	const vibeLine = (v?: Place['vibe']) => [...(v?.kinds ?? []).slice(0, 1), ...(v?.tags ?? []).slice(0, 3)].join(' · ');
	let destQuery = $state('');
	let destResults = $state<Place[]>([]);
	// road trip: where you start, optional stops, and the planned drive
	let start = $state<Place | null>(null);
	let startQuery = $state('');
	let startResults = $state<Place[]>([]);
	let stops = $state<Place[]>([]);
	let stopNote = $state<string | null>(null);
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
	// the shared library: prompts other hosts wrote, offered once there are some for this rating
	let community = $state.raw<Prompt[]>([]);
	$effect(() => {
		const r = rating;
		void ai.communityPrompts(r).then((list) => (community = list));
	});
	const pool = $derived([...library, ...community]);
	const themePacks = $derived(availablePacks.filter((p) => p.group !== 'dares' && (p.id !== 'community' || community.length > 0)));
	const dareStyles = $derived(availablePacks.filter((p) => p.group === 'dares'));
	const cast = $derived(charactersFor(rating));
	const adult = $derived(rating === '18plus' || rating === '21plus');
	let adultOk = $state(false);

	$effect(() => ui.setOccasion(occasion));

	function pickOccasion(o: Occasion) {
		occasion = o;
		if (!hostPicked) characterId = defaultCharacterFor(rating, o);
		packs = defaultPacks(o).filter((id) => packsFor(rating, o, ui.afterDark).some((p) => p.id === id));
		const adultPack = adultPackFor(rating, o);
		if (adultPack && packsFor(rating, o, ui.afterDark).some((p) => p.id === adultPack)) packs = [adultPack];
		if (o === 'night_out') promptCount = 8;
		if (o === 'solo') {
			promptCount = tuning.solo.placeCounts[1];
			timerMinutes = null;
		}
		if (o === 'weekend') {
			promptCount = perBatch * tuning.weekend.batches;
			timerMinutes = null;
		} else if (promptCount % tuning.weekend.batches === 0 && !tuning.promptCounts.includes(promptCount) && !allNight) promptCount = 12;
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
		if (r === '21plus' || r === '18plus' || !hostPicked || !charactersFor(r).some((c) => c.id === characterId)) {
			characterId = defaultCharacterFor(r, occasion);
			hostPicked = false;
		}
	}
	function setAllNight(on: boolean) {
		allNight = on;
		if (on) dropsOn = false;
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
		destResults = await geo.search(destQuery, 'destination', start ? [start] : []);
		if (destResults.length === 1 && services.geo === 'mock') destination = destResults[0];
	}

	async function searchPlace(e: SubmitEvent, role: 'start' | 'stop') {
		e.preventDefault();
		const q = role === 'start' ? startQuery : stopQuery;
		// the drive so far, in order: start, stops, destination
		const trip = [start, ...stops, destination].filter((x): x is Place => !!x);
		const found = await geo.search(q, role, role === 'stop' ? trip : destination ? [destination] : []);
		if (role === 'start') {
			startResults = found;
			if (found.length === 1 && services.geo === 'mock') start = found[0];
		} else {
			stopResults = found;
			stopNote = q.trim() && !found.length ? `Nothing called "${q.trim()}" turned up along this drive. Try adding the town name.` : null;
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
		else if (planned.distanceKm > 2 * distanceKm(start, destination) + 80)
			routeNote = `This drive comes to about ${milesLabel(planned.distanceKm)}, far longer than going straight there. A stop may be in the wrong town: remove it and search again with the town name.`;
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
		hostPlays: occasion === 'solo' ? true : hostPlays,
		allowTeams: occasion === 'solo' ? false : allowTeams,
		players: occasion === 'solo' ? undefined : who,
		about: about.trim().slice(0, 140) || undefined,
		judging: occasion === 'solo' ? 'ai_only' : !hostPlays && judging === 'votes' ? 'ai_votes' : judging,
		characterId,
		destination,
		route: occasion === 'road_trip' ? route : null,
		allNight: (occasion === 'night_out' || occasion === 'party') && allNight,
		drops: dropsOn && occasion !== 'weekend' && occasion !== 'solo' ? { size: dropSize, minutes: dropMinutes } : null,
		schedule: occasion === 'weekend' ? schedule : null,
		explore: occasion === 'solo' && exploreCenter ? { center: exploreCenter, radiusKm, places: explorePlaces } : null,
		spots: rating === '21plus' && packs.includes('pride21') && prideSpots.length ? prideSpots : null,
		afterDark: ui.afterDark
	});

	// --- prompt list: a library list right away, then AI rewrites it once the settings settle ---
	let prompts = $state<GamePrompt[]>([]);
	let draftSource = $state<'library' | 'ai'>('library');
	let drafting = $state(false);
	let custom = $state('');
	const shown = $derived(isWeekend ? assignBatches(prompts) : allNight ? assignWaves(prompts) : settings.drops ? assignDrops(prompts, settings.drops.size) : prompts);
	let customError = $state<string | null>(null);

	// Rebuild only when something that changes which prompts fit changes (keeps swaps and custom prompts otherwise).
	const listKey = $derived(JSON.stringify([who ?? null, about.trim(), community.length, occasion, rating, packs, promptCount, destination?.name ?? null, route?.spots.map((x) => x.name) ?? null, explorePlaces.map((x) => x.name), prideSpots.map((x) => x.name)]));
	let spares = $state<GamePrompt[]>([]);
	let draftFailed = $state(false);
	let draftWhy = $state<string | undefined>(undefined);
	const whyText: Record<string, string> = { declined: 'it turned this list down', cut_off: 'its answer got cut off', error: 'the AI service returned an error', no_usable: 'none of its prompts passed the checks', slow: 'it took too long', signin: 'you need to sign in again', server: 'the server had a problem', network: 'the connection dropped', empty: 'it sent back nothing' };
	let draftRun = 0;
	// AI prompts already shown for the current settings; cleared when the settings change
	let aiSeen: string[] = [];
	$effect(() => {
		void listKey;
		untrack(() => {
			prompts = buildPromptList($state.snapshot(settings) as GameSettings, Math.random, pool);
			draftSource = 'library';
			spares = [];
			aiSeen = [];
		});
		// with AI on, rewrite the list once the host stops changing settings for a moment
		if (services.ai !== 'server') return;
		const t = setTimeout(() => void draftWithAi(), 1500);
		return () => clearTimeout(t);
	});

	// seconds since the AI started writing, so the wait shows it's moving
	let draftSecs = $state(0);
	$effect(() => {
		if (!drafting) return;
		draftSecs = 0;
		const t = setInterval(() => (draftSecs += 1), 1000);
		return () => clearInterval(t);
	});
	async function draftWithAi() {
		const run = ++draftRun;
		drafting = true;
		draftFailed = false;
		// everything the host has seen for these settings, so Fresh ideas brings new ones
		const seen = [...new Set([...aiSeen, ...prompts.map((p) => p.text), ...spares.map((p) => p.text)])].slice(-80);
		const res = await ai.draftPrompts($state.snapshot(settings) as GameSettings, seen);
		if (run !== draftRun) return; // settings changed while it was writing
		drafting = false;
		if (services.ai !== 'server') {
			prompts = res.prompts; // demo: a fresh shuffle from the library
			return;
		}
		if (res.source !== 'ai') {
			draftFailed = true;
			draftWhy = res.reason;
			return; // keep the list the host is looking at
		}
		// keep any prompts the host wrote themselves
		const mine = prompts.filter((p) => p.source === 'host' && !res.prompts.some((r) => r.id === p.id));
		prompts = [...res.prompts, ...mine];
		spares = res.spares;
		aiSeen = [...aiSeen, ...res.prompts.map((p) => p.text), ...res.spares.map((p) => p.text)];
		draftSource = 'ai';
	}
	function swap(id: string) {
		const target = prompts.find((p) => p.id === id);
		// an AI spare first (same difficulty where possible), for prompts that aren't tied to a place
		if (target && !target.place && target.source !== 'host' && spares.length) {
			const i = Math.max(0, spares.findIndex((s) => s.difficulty === target.difficulty));
			const next = spares[i];
			spares = spares.filter((_, k) => k !== i);
			prompts = prompts.map((p) => (p.id === id ? next : p));
			return;
		}
		prompts = swapPrompt(settings, prompts, id, Math.random, pool);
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
	const canCreate = $derived(!!nickname.trim() && prompts.length > 0 && (!adult || adultOk) && packs.length > 0 && !weekendIssue);

	async function create() {
		creating = true;
		createError = null;
		try {
			const be = await backend();
			const list = $state.snapshot(prompts) as GamePrompt[];
			const res = await be.createGame($state.snapshot(settings) as GameSettings, isWeekend ? assignBatches(list) : settings.allNight ? assignWaves(list) : settings.drops ? assignDrops(list, settings.drops.size) : list, { nickname, preset });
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
	<a class="textlink" href={resolve('/')}>Back</a>
	<h1>New game</h1>

	{#if services.backend === 'supabase' && signedIn === false}
		<EmailSignIn why="Hosts sign in once by email. Players join as guests." onsignedin={() => (signedIn = true)} />
	{:else if signedIn !== null}
		<section class="panel stack">
			<label class="field"><span>Your name</span><input type="text" maxlength="20" autocomplete="nickname" placeholder="Captain" bind:value={nickname} /></label>
			<div class="field"><span>Photo look</span><PresetPicker bind:value={preset} /></div>
		</section>

		<section class="panel stack">
			<h2>Occasion</h2>
			<div class="chips">
				{#each occasions as o (o.id)}
					<button class="chip" aria-pressed={occasion === o.id} disabled={!o.available} onclick={() => pickOccasion(o.id)}>{o.label}{o.available ? '' : ' (soon)'}</button>
				{/each}
			</div>
			<label class="field"><span>Game name</span><input type="text" maxlength="60" placeholder={settings.title} bind:value={title} /></label>
			{#if !isSolo}
				<div class="field"><span>Who's playing</span>
					<div class="chips">
						{#each [['two', 'Just two of us'], ['small', '3 to 5'], ['group', '6 or more']] as [id, label] (id)}
							<button class="chip" aria-pressed={who === id} onclick={() => ((players = id as Who), (whoPicked = true))}>{label}</button>
						{/each}
					</div>
				</div>
			{/if}
			<label class="field"><span>What's going on (optional)</span><input type="text" maxlength="140" placeholder={isSolo ? 'Biking the coast trail' : who === 'two' ? 'Date night, loser buys dessert' : 'Mia’s 30th, college friends'} bind:value={about} /></label>
			{#if isSolo}
				<div class="field"><span>Where</span>
					<button class="btn quiet" onclick={useMyLocation} disabled={finding}>{finding && !exploreCenter ? 'Finding you…' : 'Use my location'}</button>
				</div>
				<form class="searchrow" onsubmit={searchExplore}>
					<label class="field"><span>Or search a city or neighborhood</span>
						<input type="search" placeholder="Where you're visiting" bind:value={exploreQuery} />
					</label>
					<button class="btn small quiet" type="submit">Search</button>
				</form>
				{#if exploreResults.length > 1}
					<div class="chips">{#each exploreResults as d (d.placeId ?? d.name)}<button class="chip" onclick={() => pickExplore(d)}>{d.name}</button>{/each}</div>
				{/if}
				<div class="field"><span>How far you'll go</span>
					<div class="chips">{#each tuning.solo.radiusChoices as km (km)}<button class="chip" aria-pressed={radiusKm === km} onclick={() => pickRadius(km)}>{radiusLabel(km)}</button>{/each}</div>
				</div>
				<p class="muted small">{activity.id === 'general' ? 'Tip: put what you\'re doing in the game name, like "Mountain biking" or "Coffee crawl", and the places and prompts will fit it.' : `Planning for: ${activity.label}, from the game name.`}</p>
				{#if exploreCenter}<p class="small">Exploring around <strong>{exploreCenter.name}</strong>{finding ? ' · finding places…' : explorePlaces.length ? ` · ${explorePlaces.length} places found` : ''}</p>{/if}
				{#if exploreNote}<p class="notice" role="status">{exploreNote}</p>{/if}
			{/if}
			{#if occasion === 'road_trip'}
				<form class="searchrow" onsubmit={(e) => searchPlace(e, 'start')}>
					<label class="field"><span>Start</span>
						<input type="search" placeholder="Home, a town or an address" bind:value={startQuery} />
					</label>
					<button class="btn small quiet" type="submit">Search</button>
				</form>
				{#if startResults.length > 1 || (services.geo !== 'mock' && startResults.length)}
					<div class="chips">
						{#each startResults as d (d.placeId ?? d.name)}
							<button class="chip" aria-pressed={start?.name === d.name} onclick={() => (start = d)}>{d.name}{d.area ? `, ${d.area}` : ''}</button>
						{/each}
					</div>
				{/if}
				{#if start}<p class="small">Start: <strong>{start.name}</strong> <button class="btn small quiet" onclick={() => (start = null)} aria-label="Clear the start">Clear</button></p>{/if}

				<form class="searchrow" onsubmit={searchDest}>
					<label class="field"><span>Destination</span>
						<input type="search" placeholder="Arena, stadium or town" bind:value={destQuery} />
					</label>
					<button class="btn small quiet" type="submit">Search</button>
				</form>
				{#if destResults.length > 1 || (services.geo !== 'mock' && destResults.length)}
					<div class="chips">
						{#each destResults as d (d.placeId ?? d.name)}
							<button class="chip" aria-pressed={destination?.name === d.name} onclick={() => (destination = d)}>{d.name}{d.area ? `, ${d.area}` : ''}</button>
						{/each}
					</div>
				{/if}
				{#if destination}<p class="small">Destination: <strong>{destination.name}</strong> <button class="btn small quiet" onclick={() => (destination = null)} aria-label="Clear the destination">Clear</button></p>{/if}

				{#if stops.length < 3}
					<form class="searchrow" onsubmit={(e) => searchPlace(e, 'stop')}>
						<label class="field"><span>Stops (optional, up to 3)</span>
							<input type="search" placeholder="Lunch spot, a friend's town" bind:value={stopQuery} />
						</label>
						<button class="btn small quiet" type="submit" disabled={!stopQuery.trim()}>Add stop</button>
					</form>
				{/if}
				{#if stopNote}<p class="small" role="status">{stopNote}</p>{/if}
				{#if stopResults.length > 1 || (services.geo !== 'mock' && stopResults.length)}
					<div class="chips">
						{#each stopResults as d (d.placeId ?? d.name)}
							<button class="chip" onclick={() => addStop(d)}>Add {d.name}{d.area ? `, ${d.area}` : ''}</button>
						{/each}
					</div>
				{/if}
				{#if stops.length}
					<ul class="plain small">
						{#each stops as st (st.name)}
							<li>Stop: <strong>{st.name}</strong>{st.area ? ` (${st.area})` : ''} <button class="btn small quiet" onclick={() => (stops = stops.filter((x) => x.name !== st.name))} aria-label="Remove the stop {st.name}">Remove</button></li>
						{/each}
					</ul>
				{/if}

				<div class="stack route">
					<button class="btn small" onclick={planDrive} disabled={!start || !destination || planning}>
						{planning ? 'Planning the drive…' : route ? 'Plan the drive again' : 'Plan the drive'}
					</button>
					{#if !start || !destination}<p class="muted small">Add a start and destination for prompts along the drive.</p>{/if}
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
				<form class="searchrow" onsubmit={searchDest}>
					<label class="field"><span>{occasion === 'night_out' ? 'Where to?' : 'Where? (optional)'}</span>
						<input type="search" placeholder={occasion === 'night_out' ? 'Bar name or neighborhood' : 'Venue, house or neighborhood'} bind:value={destQuery} />
					</label>
					<button class="btn small quiet" type="submit">Search</button>
				</form>
				{#if destResults.length > 1 || (services.geo !== 'mock' && destResults.length)}
					<div class="chips">
						{#each destResults as d (d.placeId ?? d.name)}
							<button class="chip" aria-pressed={destination?.name === d.name} onclick={() => (destination = d)}>{d.name}{d.area ? `, ${d.area}` : ''}</button>
						{/each}
					</div>
				{/if}
				{#if destination}
					<p class="small">Tonight: <strong>{destination.name}</strong>{destination.vibe ? ` · ${vibeLine(destination.vibe)}` : destination.kind ? ` (${destination.kind.toLowerCase()})` : ''} <button class="btn small quiet" onclick={() => (destination = null)} aria-label="Clear the place">Clear</button></p>
				{/if}
			{/if}
		</section>

		<section class="panel stack">
			<h2>Rating</h2>
			<div class="chips">
				{#each ratings as r (r)}
					<button class="chip" aria-pressed={rating === r} onclick={() => pickRating(r)}>{ratingLabels[r]}</button>
				{/each}
			</div>
			{#if adult}
				<label class="check">
					<input type="checkbox" bind:checked={adultOk} />
					<span>I'm {rating === '21plus' ? '21' : '18'} or older. Each player confirms their own age before joining.</span>
				</label>
			{/if}
			<div class="field"><span>Prompt packs</span>
				<div class="chips">
					{#each themePacks as p (p.id)}
						<button class="chip" aria-pressed={packs.includes(p.id)} onclick={() => togglePack(p.id)} aria-describedby="pack-{p.id}">{p.name}{p.id === 'community' ? ` (${community.length})` : ''}<span class="sr-only" id="pack-{p.id}">{p.blurb}</span></button>
					{/each}
				</div>
			</div>
			{#if rating === '21plus' && packs.includes('pride21')}
				<div class="field"><span>LGBTQ+ spots nearby (optional)</span>
					<button class="btn quiet" onclick={findPrideSpots} disabled={findingPride}>{findingPride ? 'Looking…' : prideSpots.length ? 'Look again' : 'Find spots on Google'}</button>
					{#if prideSpots.length}
						<ul class="plain small">{#each prideSpots as sp (sp.name)}<li>{sp.name}{sp.kind ? ` · ${sp.kind}` : ''} <button class="btn small quiet" onclick={() => (prideSpots = prideSpots.filter((x) => x.name !== sp.name))} aria-label="Remove {sp.name}">Remove</button></li>{/each}</ul>
						<p class="muted small">Each spot gets one prompt, and photos there count only when you're at the spot.</p>
					{/if}
					{#if prideNote}<p class="notice" role="status">{prideNote}</p>{/if}
				</div>
			{/if}
			{#if dareStyles.length}
				<div class="field"><span>Dare styles (optional)</span>
					<div class="chips">
						{#each dareStyles as p (p.id)}
							<button class="chip" aria-pressed={packs.includes(p.id)} onclick={() => togglePack(p.id)} aria-describedby="pack-{p.id}">{p.name}<span class="sr-only" id="pack-{p.id}">{p.blurb}</span></button>
						{/each}
					</div>
					{#if dareStyles.some((p) => packs.includes(p.id))}<p class="muted small">{dareStyles.filter((p) => packs.includes(p.id)).map((p) => p.blurb).join(' · ')}</p>{/if}
				</div>
			{/if}
		</section>

		<section class="panel stack">
			<h2>Gameplay</h2>
			{#if occasion === 'night_out' || occasion === 'party'}
				<label class="check">
					<input type="checkbox" checked={allNight} onchange={(e) => setAllNight(e.currentTarget.checked)} />
					<span>All night: new prompts every {tuning.allNight.waveMinutes} min, last wave double</span>
				</label>
			{/if}
			{#if !isWeekend && !isSolo}
				<label class="check">
					<input type="checkbox" checked={dropsOn} onchange={(e) => ((dropsOn = e.currentTarget.checked), dropsOn && allNight && setAllNight(false))} />
					<span>Timed drops: a few prompts at a time, first good photo gets +{tuning.drops.bonus}</span>
				</label>
				{#if dropsOn}
					<div class="field"><span>Prompts per drop</span>
						<div class="chips">{#each tuning.drops.sizes as n (n)}<button class="chip" aria-pressed={dropSize === n} onclick={() => (dropSize = n)}>{n}</button>{/each}</div>
					</div>
					<div class="field"><span>New drop every</span>
						<div class="chips">{#each tuning.drops.minutes as m (m)}<button class="chip" aria-pressed={dropMinutes === m} onclick={() => (dropMinutes = m)}>{m} min</button>{/each}</div>
					</div>
					<p class="muted small">{Math.ceil(promptCount / dropSize)} drops over about {Math.max(0, Math.ceil(promptCount / dropSize) - 1) * dropMinutes + dropMinutes} min. The final drop counts double.</p>
				{/if}
			{/if}
			{#if isWeekend}
				<p class="muted small">The first batch opens when you start the game. The others open on their own, or you can open them early.</p>
				<label class="field"><span>Second batch opens</span><input type="datetime-local" bind:value={satAt} /></label>
				<label class="field"><span>Third batch opens (double points)</span><input type="datetime-local" bind:value={sunAt} /></label>
				<label class="field"><span>Game ends</span><input type="datetime-local" bind:value={endAt} /></label>
				{#if weekendIssue}<p class="notice" role="alert">{weekendIssue}</p>{/if}
				<div class="field"><span>Prompts per batch</span>
					<div class="chips">{#each tuning.weekend.perBatch as n (n)}<button class="chip" aria-pressed={perBatch === n} onclick={() => ((perBatch = n), (promptCount = n * tuning.weekend.batches))}>{n}</button>{/each}</div>
				</div>
			{:else}
			<div class="field"><span>{isSolo ? 'Places' : 'Prompts'}</span>
				<div class="chips">{#each isSolo ? tuning.solo.placeCounts : allNight ? tuning.allNight.promptCounts : tuning.promptCounts as n (n)}<button class="chip" aria-pressed={promptCount === n} onclick={() => (promptCount = n)}>{n}</button>{/each}</div>
			</div>
			<div class="field"><span>Timer</span>
				{#if allNight}
					<p class="muted small">No timer. You end it.</p>
				{:else}
					<div class="chips">{#each tuning.timerChoices as t (String(t))}<button class="chip" aria-pressed={timerMinutes === t} onclick={() => (timerMinutes = t)}>{t ? `${t} min` : 'No timer'}</button>{/each}</div>
				{/if}
			</div>
			{/if}
			{#if isSolo}
				<p class="muted small">The AI checks each photo. When it isn't sure, you decide.</p>
			{:else}
			<div class="field"><span>Judging</span>
				<div class="chips">
					<button class="chip" aria-pressed={judging === 'ai_votes' || (!hostPlays && judging === 'votes')} onclick={() => (judging = 'ai_votes')}>{hostPlays ? 'AI, then vote' : 'AI, then you'}</button>
					{#if hostPlays}<button class="chip" aria-pressed={judging === 'votes'} onclick={() => (judging = 'votes')}>Group votes</button>{/if}
					<button class="chip" aria-pressed={judging === 'ai_only'} onclick={() => (judging = 'ai_only')}>AI only</button>
				</div>
			</div>
			<label class="check"><input type="checkbox" bind:checked={hostPlays} /><span>I'm playing too</span></label>
			{#if !hostPlays}<p class="muted small">You and the AI judge every photo. Players don't vote. You can name judges during the game.</p>{/if}
			<label class="check"><input type="checkbox" bind:checked={allowTeams} /><span>Allow teams</span></label>
			{#if allowTeams}<p class="muted small">Players can start a team or ask to join one. Each team's lead lets people in.</p>{/if}
			{/if}
			<div class="field"><span>Host</span>
				<div class="chips">{#each cast as c (c.id)}<button class="chip" aria-pressed={characterId === c.id} onclick={() => ((characterId = c.id), (hostPicked = true))}>{c.name}</button>{/each}</div>
				<p class="muted small">{cast.find((c) => c.id === characterId)?.role}</p>
			</div>
		</section>

		<section class="panel stack">
			<div class="spread">
				<h2>Prompts ({prompts.length})</h2>
				<button class="btn small quiet" onclick={draftWithAi} disabled={drafting}>{drafting ? 'Writing…' : services.ai === 'server' ? 'Fresh ideas from AI' : 'Shuffle'}</button>
			</div>
			{#if services.ai === 'server'}
				<p class="small muted" role="status">{drafting ? `Writing ${promptCount} prompts for this game… ${draftSecs}s. The list below is a stand-in until they arrive.` : draftFailed ? `The AI couldn't write prompts just now${draftWhy && whyText[draftWhy] ? ` (${whyText[draftWhy]})` : ''}, so these are from the library. Try Fresh ideas again.` : draftSource === 'ai' ? 'Written for this game by AI.' : ''}</p>
			{/if}
			<ol class={["plist", { waiting: drafting && draftSource === 'library' }]} aria-busy={drafting}>
				{#each shown as p (p.id)}
					<li>
						<div class="pbody">
							<span class="ptext">{p.text}</span>
							{#if isWeekend || isRoutePrompt(p) || p.place || p.placeholder || p.lastCall || (p.wave ?? 0) > 0}
								<span class="tags">
									{#if isMystery(p)}<span class="tag">{placeLabel(p)}</span>{:else if isRoutePrompt(p)}<span class="tag">Drive · {p.place?.name}</span>{:else if p.place}<span class="tag">Near {p.place.name}</span>{/if}
									{#if p.placeholder}<span class="tag">Placeholder</span>{/if}
									{#if isWeekend}<span class="tag">{(p.wave ?? 0) === 0 ? 'Batch 1 · at start' : `${schedule.labels[(p.wave ?? 1) - 1]}${p.lastCall ? ' · 2×' : ''}`}</span>
									{:else if p.lastCall}<span class="tag">Last call · 2×</span>{:else if (p.wave ?? 0) > 0}<span class="tag">Wave {(p.wave ?? 0) + 1}</span>{/if}
								</span>
							{/if}
						</div>
						<span class="pmeta">{p.points}</span>
						<button class="icon" onclick={() => swap(p.id)} aria-label="Swap {p.text}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.6-4.5M4 13a8 8 0 0 0 14.6 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /><path d="M5 3v4h4M19 21v-4h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg></button>
						<button class="icon" onclick={() => remove(p.id)} aria-label="Remove {p.text}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg></button>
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
				{creating ? 'Creating…' : !nickname.trim() ? 'Add your name to continue' : adult && !adultOk ? 'Confirm your age first' : 'Create game'}
			</button>
		</div>
	{/if}
</main>

<style>
	.plist.waiting {
		opacity: 0.4;
		transition: opacity 0.3s;
	}
	.plist {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.plist li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto auto;
		gap: 4px;
		align-items: center;
		padding: 12px 0;
		border-bottom: 1px solid var(--line);
	}
	.plist li:first-child {
		padding-top: 0;
	}
	.pbody {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding-right: 8px;
	}
	.ptext {
		line-height: 1.35;
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.tag {
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1;
		padding: 5px 8px;
		border-radius: 6px;
		background: var(--bg2);
		color: var(--card-muted);
		white-space: nowrap;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.pmeta {
		font-weight: 700;
		color: var(--card-muted);
		font-size: 0.875rem;
		min-width: 2ch;
		text-align: right;
		padding-right: 4px;
	}
	.icon {
		width: 44px;
		height: 44px;
		border: 0;
		border-radius: 12px;
		background: transparent;
		color: var(--card-muted);
		display: grid;
		place-items: center;
		cursor: pointer;
	}
	.icon:hover {
		background: var(--bg2);
		color: var(--card-ink);
	}
	.plain {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: 8px;
	}
	.route {
		border-top: 1px solid var(--line);
		padding-top: 16px;
	}
	.spots {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: 8px;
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
	.searchrow {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 8px;
		align-items: end;
	}
	.searchrow .btn {
		min-height: 48px;
	}
	.big {
		min-height: 56px;
		font-size: 1.0625rem;
	}
	.sticky {
		padding-bottom: var(--safe-b);
	}
</style>
