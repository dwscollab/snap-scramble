<script lang="ts">
	import { goto } from '$app/navigation';
	import { isMystery, placeLabel } from '$lib/game/mystery';
	import { trackGame } from '$lib/analytics';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import CaptureSheet from '$lib/components/CaptureSheet.svelte';
	import HostLineBanner from '$lib/components/HostLineBanner.svelte';
	import InstantPrint from '$lib/components/InstantPrint.svelte';
	import MapView from '$lib/components/MapView.svelte';
	import PresetPicker from '$lib/components/PresetPicker.svelte';
	import { getCharacter } from '$lib/content/characters';
	import { occasions, tuning } from '$lib/game/config';
	import { canFavorite, photoFor, photoView, sameSide, teamMembers, teamOf, timeLeftMs, veilFor } from '$lib/game/rules';
	import TeamPanel from '$lib/components/TeamPanel.svelte';
	import HostPlayers from '$lib/components/HostPlayers.svelte';
	import { GameSession } from '$lib/game/session.svelte';
	import type { GamePrompt, Photo, PresetId } from '$lib/game/types';
	import { flush, onQueueChange, onQueueError } from '$lib/photo/queue';
	import { demoDrive, demoLocation } from '$lib/photo/location';
	import { isLocked, isRoutePrompt, kmAhead, milesLabel, shouldUnlock } from '$lib/game/route';
	import { batchLabel, dropBonusEnds, nextWave, waveDueAt } from '$lib/game/waves';
	import { isMock } from '$lib/services/env';
	import { ui } from '$lib/ui/theme.svelte';

	const session = new GameSession(page.params.id!);
	let tab = $state<'prompts' | 'feed' | 'map' | 'scores'>('prompts');
	let shooting = $state<GamePrompt | null>(null);
	let now = $state(Date.now());
	let queued = $state(0);
	let qr = $state('');
	let passenger = $state<boolean | null>(null);
	let showPreset = $state(false);
	let myPreset = $state<PresetId>('none');

	const s = $derived(session.snapshot);
	const game = $derived(session.game);
	/** The occasion's name above the title, left out when the title already says it. */
	const occLabel = $derived.by(() => {
		const label = game ? occasions.find((o) => o.id === game.occasion)?.label : undefined;
		return label && game && label.toLowerCase() !== game.title.trim().toLowerCase() ? label : '';
	});
	// Count a finished game once, from the host's phone only.
	$effect(() => {
		if (!game || !session.isHost || game.status !== 'ended') return;
		const k = `snap:counted:${game.id}`;
		try {
			if (localStorage.getItem(k)) return;
			localStorage.setItem(k, '1');
		} catch {
			return;
		}
		trackGame('game_finished', game);
	});
	const meId = $derived(session.playerId);
	const left = $derived(game ? timeLeftMs(game, now) : null);
	const myPhotos = $derived(s && meId ? s.photos.filter((p) => p.playerId === meId) : []);
	// Sensitive photos: blurred in adult games, hidden from other players in family games until the host keeps them.
	const viewOf = (p: Photo) => (game ? photoView(p, game, meId, session.isHost) : 'show');
	const feed = $derived(s ? [...s.photos].filter((p) => viewOf(p) !== 'hidden').sort((a, b) => b.createdAt - a.createdAt) : []);
	const mappable = $derived(s ? s.photos.filter((p) => viewOf(p) !== 'hidden') : []);
	const myFavs = $derived(s && meId ? s.favorites.filter((f) => f.playerId === meId).map((f) => f.photoId) : []);
	const playing = $derived(!!session.player && (!session.isHost || !!game?.hostPlays));

	$effect(() => {
		if (game) ui.setOccasion(game.occasion);
	});
	// An adult game keeps its dark theme on every phone in it, whatever this phone's unlock says.
	$effect(() => {
		ui.gameAfterDark = !!game?.afterDark;
		return () => (ui.gameAfterDark = false);
	});

	$effect(() => {
		if (game?.status === 'ended') goto(resolve('/game/[id]/recap', { id: session.gameId }), { replaceState: true });
	});

	onMount(() => {
		void session.start();
		try {
			const v = sessionStorage.getItem(`snap:passenger:${session.gameId}`);
			passenger = v === null ? null : v === '1';
		} catch {
			/* ignore */
		}
		const clock = setInterval(() => (now = Date.now()), 1000);
		const offQueue = onQueueChange((n) => (queued = n));
		const offErr = onQueueError((msg) => (alertMsg = `A photo didn't post: ${msg}`));
		void flush();
		return () => {
			clearInterval(clock);
			offQueue();
			offErr();
			session.stop();
		};
	});

	// Join QR (not in the demo: the demo lives on one phone).
	$effect(() => {
		if (!game || game.status !== 'lobby' || isMock) return;
		const url = `${location.origin}/join/${game.code}`;
		void import('qrcode').then((q) => q.toDataURL(url, { margin: 1, width: 240 })).then((d) => (qr = d));
	});

	// Host's phone: time warnings, the end of the timer, and the demo players' turns.
	const warned = new Set<number>();
	let endSent = false;
	$effect(() => {
		if (!session.isHost || !game) return;
		if (game.status === 'live' && left !== null) {
			for (const m of tuning.timeWarningsMin) {
				if (left <= m * 60_000 && left > (m - 1) * 60_000 + 1000 && !warned.has(m) && (game.timerMinutes ?? 0) > m) {
					warned.add(m);
					void session.api().then((b) => b.timeWarning(game.id, m));
				}
			}
			if (left === 0 && !endSent) {
				endSent = true;
				void session.api().then((b) => b.end(game.id));
			}
		}
	});
	$effect(() => {
		if (!isMock || !session.isHost || !game || (game.status !== 'live' && game.status !== 'favorites')) return;
		const id = game.id;
		const t = setInterval(() => void session.api().then((b) => b.tickDemo?.(id)), 7000);
		return () => clearInterval(t);
	});

	// --- route prompts: they open as someone in the car gets close ---
	const locked = $derived(game ? game.prompts.filter((p) => isLocked(p) && isRoutePrompt(p)).sort((a, b) => (a.alongKm ?? 0) - (b.alongKm ?? 0)) : []);
	// --- all-night games: waves of new prompts; any phone drops one once it's due ---
	const wave = $derived(game ? nextWave(game.prompts) : null);
	const waveSize = $derived(game && wave !== null ? game.prompts.filter((p) => p.wave === wave).length : 0);
	const waveIsLast = $derived(!!game && wave !== null && game.prompts.some((p) => p.wave === wave && p.lastCall));
	const waveDue = $derived(game && wave !== null ? waveDueAt(game, wave) : null);
	const foundCount = $derived(game && meId ? game.prompts.filter((p) => photoFor(session.snapshot!, meId!, p.id)?.status === 'pass').length : 0);
	const waveName = $derived(game && wave !== null ? batchLabel(game, wave) : null);
	/** m:ss for a countdown. */
	const clock = (msLeft: number) => {
		const t = Math.max(0, Math.ceil(msLeft / 1000));
		return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
	};
	/** Timed drops: who got the bonus on this prompt, or how long is left to get it. */
	function bonusTag(p: GamePrompt): string | null {
		if (!game?.drops || !s) return null;
		const ends = dropBonusEnds(game, p);
		if (ends === null) return null;
		const first = s.photos.filter((x) => x.promptId === p.id && x.status === 'pass').sort((a, b) => a.createdAt - b.createdAt)[0];
		if (first) return first.createdAt <= ends ? (meId && sameSide(game, first.playerId, meId) ? `+${tuning.drops.bonus} bonus: yours` : `+${tuning.drops.bonus} bonus: ${session.nickname(first.playerId)}`) : null;
		return now < ends ? `+${tuning.drops.bonus} if first · ${clock(ends - now)}` : null;
	}
	const dueText = (t: number) =>
		t - now > 3 * 60 * 60_000 ? `opens ${new Date(t).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.` : `in about ${Math.max(1, Math.ceil((t - now) / 60000))} min.`;
	const waveSent = new Set<number>();
	$effect(() => {
		if (!game || game.status !== 'live' || wave === null || waveDue === null || now < waveDue || waveSent.has(wave)) return;
		const w = wave;
		waveSent.add(w);
		void session.api().then((b) => b.unlockWave(game.id, w, 'time')).catch(() => waveSent.delete(w));
	});
	function dropWaveNow() {
		if (game && wave !== null) void act((b) => b.unlockWave(game.id, wave!, 'host'));
	}
	const openPrompts = $derived(game ? game.prompts.filter((p) => !isLocked(p)) : []);
	let here = $state<{ lat: number; lng: number } | null>(null);
	let geoOff = $state(false);
	const asked = new Set<string>();
	// Watch only while the hunt is live, there's something left to open, and this phone
	// shows prompts (a passenger) or runs the game. Drivers' phones stay out of it.
	const watching = $derived(!!game && game.status === 'live' && locked.length > 0 && (session.isHost || (playing && passenger === true)));
	$effect(() => {
		if (!watching || !game) return;
		const g = game;
		if (isMock) {
			const tick = () => (here = demoLocation(g, Date.now(), 0));
			tick();
			const t = setInterval(tick, 4000);
			return () => clearInterval(t);
		}
		if (!('geolocation' in navigator)) {
			geoOff = true;
			return;
		}
		const w = navigator.geolocation.watchPosition(
			(pos) => {
				geoOff = false;
				here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
			},
			() => (geoOff = true),
			{ enableHighAccuracy: false, maximumAge: 60_000, timeout: 30_000 }
		);
		return () => navigator.geolocation.clearWatch(w);
	});
	$effect(() => {
		if (!here || !game) return;
		const pos = here;
		for (const p of locked) {
			if (asked.has(p.id) || !shouldUnlock(p, pos, game.route)) continue;
			asked.add(p.id);
			void session.api().then((b) => b.unlockPrompt(game.id, p.id, { near: pos })).catch(() => asked.delete(p.id));
		}
	});
	function openNow(p: GamePrompt) {
		void act((b) => b.unlockPrompt(game!.id, p.id, 'host'));
	}
	function driveAhead() {
		if (!game) return;
		demoDrive.skip(game.id, 10);
		here = demoLocation(game, Date.now(), 0);
	}

	function setPassenger(v: boolean) {
		passenger = v;
		try {
			sessionStorage.setItem(`snap:passenger:${session.gameId}`, v ? '1' : '0');
		} catch {
			/* ignore */
		}
	}

	const fmt = (ms: number) => {
		const h = Math.floor(ms / 3_600_000);
		if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
		if (h >= 1) return `${h}h ${Math.floor((ms % 3_600_000) / 60000)}m`;
		return `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
	};
	const tilt = (id: string) => ((id.charCodeAt(id.length - 1) % 7) - 3) * 1.2;
	const stampFor = (p: Photo) => (p.location ? (p.placeName ?? '') : 'Location unknown') + (p.location?.source === 'demo' ? ' · demo location' : '');

	async function act(fn: (b: Awaited<ReturnType<typeof session.api>>) => Promise<unknown>) {
		try {
			await fn(await session.api());
		} catch (e) {
			alertMsg = e instanceof Error ? e.message : 'Something went wrong';
		}
	}
	let alertMsg = $state<string | null>(null);

	function statusOf(prompt: GamePrompt) {
		if (!s || !meId) return null;
		const own = photoFor(s, meId, prompt.id)?.status ?? null;
		if (own === 'pass') return own;
		// on a team, a teammate's passing photo counts for everyone
		const team = teamOf(s.game, meId);
		if (team && teamMembers(s.game, team.id).some((id) => id !== meId && photoFor(s!, id, prompt.id)?.status === 'pass')) return 'pass';
		return own;
	}
</script>

{#snippet comingUp()}
	{#if game && game.status === 'live' && wave !== null}
		<section class="panel stack coming" aria-labelledby="wave-title">
			<h2 id="wave-title">{waveName ? `Next batch: ${waveName}` : game.drops ? (waveIsLast ? 'Final drop' : 'Next drop') : waveIsLast ? 'Last call is coming' : 'Next wave'}</h2>
			{#if game.drops && waveDue !== null && waveDue > now}
				<p class="countdown" role="timer" aria-label="Next drop in {clock(waveDue - now)}">{clock(waveDue - now)}</p>
			{/if}
			<p class="small">
				{waveSize} new {waveSize === 1 ? 'prompt' : 'prompts'}{waveIsLast ? ', worth double' : ''}{game.drops ? `. First good photo on each gets +${tuning.drops.bonus}.` : ''}
				{#if !game.drops}{waveDue !== null && waveDue > now ? dueText(waveDue) : 'any moment now.'}{:else if waveDue === null || waveDue <= now}Any moment now.{/if}
			</p>
			{#if session.isHost}<button class="btn small quiet" onclick={dropWaveNow}>{waveName ? 'Open it now' : 'Drop it now'}</button>{/if}
		</section>
	{/if}
	{#if game && locked.length}
		<section class="panel stack coming" aria-labelledby="coming-title">
			<h2 id="coming-title">Coming up</h2>
			<p class="muted small">
				Opens within about {milesLabel(tuning.routeUnlockKm)}.
				{geoOff && !isMock ? (session.isHost ? 'Location is off, so you can open them by hand.' : 'Location is off on this phone.') : ''}
			</p>
			<ol class="upcoming">
				{#each locked as p (p.id)}
					{const ahead = $derived(kmAhead(p, here, game.route))}
					<li>
						<span class="lock" aria-hidden="true">🔒</span>
						<span>
							<strong>{isMystery(p) ? placeLabel(p) : `Near ${p.place?.name}`}</strong>
							<span class="small muted">{ahead === null ? `${milesLabel(p.alongKm ?? 0)} into the drive` : ahead < 1 ? 'opening any moment' : `about ${milesLabel(ahead)} ahead`} · {p.points} pts</span>
						</span>
						{#if session.isHost}<button class="btn small quiet" onclick={() => openNow(p)} aria-label="Open now: {isMystery(p) ? placeLabel(p) : `the prompt near ${p.place?.name}`}">Open now</button>{/if}
					</li>
				{/each}
			</ol>
			{#if isMock && session.isHost && game.status === 'live'}
				<button class="btn small quiet" onclick={driveAhead}>Drive ahead 10 minutes (demo)</button>
			{/if}
		</section>
	{/if}
{/snippet}

<svelte:head><title>{game ? `${game.title} · Snap Scramble` : 'Snap Scramble'}</title></svelte:head>

{#if session.loading}
	<main class="wrap"><p>Loading the game…</p></main>
{:else if session.error || !s || !game}
	<main class="wrap stack">
		<h1>Game not found</h1>
		<p class="muted">{session.error}</p>
		<a class="btn" href={resolve('/')}>Home</a>
	</main>
{:else}
	<main class="wrap stack">
		<header class="spread top">
			<div>
				<p class="muted small">{#if occLabel}{occLabel} · code{:else}Code{/if} <strong>{game.code}</strong></p>
				<h1 class="title">{game.title}</h1>
			</div>
			{#if left !== null && game.status === 'live'}<span class={['clock', { 'low': left < 60_000 }]} role="timer" aria-label={left >= 3_600_000 ? `Time left about ${Math.round(left / 3_600_000)} hours` : `Time left ${Math.ceil(left / 60000)} minutes`}>{fmt(left)}</span>{/if}
		</header>

		{#if game.occasion === 'solo' && game.status !== 'lobby'}
			<div class="progress" role="status">
				<span><strong>{foundCount} of {game.prompts.length}</strong> found</span>
				<span class="bar" aria-hidden="true"><span style="width: {(100 * foundCount) / Math.max(1, game.prompts.length)}%"></span></span>
			</div>
		{/if}
		<HostLineBanner lines={s.lines} characterId={game.characterId} />
		{#if alertMsg}<p class="notice" role="alert">{alertMsg} <button class="btn small quiet" onclick={() => (alertMsg = null)}>OK</button></p>{/if}
		{#if queued}<p class="notice" role="status">{queued === 1 ? '1 photo' : `${queued} photos`} uploading. {queued > 1 ? 'They go one at a time and' : 'It'} {queued > 1 ? 'keep' : 'keeps'} waiting on this phone if the signal drops.</p>{/if}

		{#if session.isHost && game.status !== 'ended'}<HostPlayers {s} {now} {act} />{/if}
		{#if game.allowTeams && meId && session.player && game.status !== 'ended' && game.status !== 'favorites'}
			<TeamPanel {s} {meId} {act} link={async () => (await session.api()).teamLink(game.id, meId)} />
		{/if}

		{#if !session.player && !session.isHost}
			<div class="panel stack">
				<p>You're not in this game yet.</p>
				<a class="btn" href={resolve('/join/[code]', { code: game.code })}>Join</a>
			</div>
		{:else if game.status === 'lobby'}
			<section class="panel stack lobby">
				<h2>Waiting room</h2>
				<p class="muted">Join with code</p>
				<p class="code" aria-label="Join code {game.code.split('').join(' ')}">{game.code}</p>
				{#if qr}<img class="qr" src={qr} alt="QR code to join this game" width="200" height="200" />{/if}
				<ul class="players">
					{#each s.players as p (p.id)}<li>{p.nickname}{#if p.isHost}<span class="badge">host</span>{/if}{#if p.isBot}<span class="badge">simulated</span>{/if}</li>{/each}
				</ul>
				{#if isMock && session.isHost}
					<button class="btn quiet" onclick={() => act((b) => b.addDemoPlayers!(game.id, 3))} disabled={s.players.filter((p) => p.isBot).length >= 4}>Add 3 demo players</button>
					<p class="muted small">Demo players shoot and vote so you can try the whole game.</p>
				{/if}
				{#if session.isHost}
					<button class="btn block" onclick={() => act((b) => b.start(game.id))}>Start the hunt</button>
				{:else}
					<p class="muted">Waiting for the host to start.</p>
				{/if}
				<p class="muted small">{game.prompts.length} prompts{game.timerMinutes ? ` · ${game.timerMinutes} min` : ''} · hosted by {getCharacter(game.characterId).name}</p>
			</section>
		{:else if game.status === 'favorites'}
			<section class="stack">
				<h2>Pick your favorites</h2>
				<p class="muted">Pick up to {tuning.favoriteVotesPerPlayer}, not your own. +{tuning.favoritePoints} each.</p>
				<div class="grid">
					{#each s.photos.filter((p) => p.status === 'pass') as p (p.id)}
						{const picked = $derived(myFavs.includes(p.id))}
						<div class={['fav', { picked }]}>
							<InstantPrint src={session.url(p)} caption={session.promptText(p.promptId)} by={session.nickname(p.playerId)} width="100%" tilt={tilt(p.id)} pressed={p.playerId === meId ? undefined : picked} onclick={meId && canFavorite(s, meId, p.id) ? () => act((b) => b.toggleFavorite(game.id, meId!, p.id)) : undefined}  {...veilFor(viewOf(p))} />
							{#if picked}<span class="star" aria-hidden="true">Favorite</span>{/if}
						</div>
					{/each}
				</div>
				{#if session.isHost}
					<button class="btn block" onclick={() => act((b) => b.finish(game.id))}>Show the recap</button>
				{:else}
					<p class="muted">The host opens the recap next.</p>
				{/if}
			</section>
		{:else}
			<!-- live -->
			{#if session.myVotes.length && playing}
				{const v = $derived(session.myVotes[0])}
				<section class="panel stack vote">
					<h2>Does this count?</h2>
					<InstantPrint src={session.url(v)} caption={session.promptText(v.promptId)} by={session.nickname(v.playerId)} width={220} {...veilFor(viewOf(v))} />
					<div class="row">
						<button class="btn" onclick={() => act((b) => b.vote(game.id, v.id, meId!, true))}>It counts</button>
						<button class="btn quiet" onclick={() => act((b) => b.vote(game.id, v.id, meId!, false))}>Not quite</button>
					</div>
				</section>
			{/if}
			{#if session.hostRulings.length && session.isHost}
				{const h = $derived(session.hostRulings[0])}
				<section class="panel stack vote">
					<h2>Your call, host</h2>
					<InstantPrint src={session.url(h)} caption={session.promptText(h.promptId)} by={session.nickname(h.playerId)} width={220} sensitive={!!h.judge?.sensitive} />
					{#if h.judge?.sensitive}
						<p class="muted small">It's your call. It stays blurred{game.rating === 'family' || game.rating === 'teen' ? ' and hidden from players until you decide' : ''}.</p>
					{/if}
					{#if h.playerId === meId}<p class="muted small">This is your photo, so let the group decide.</p>{/if}
					<div class="row">
						<button class="btn" onclick={() => act((b) => b.hostRule(game.id, h.id, 'pass'))}>Counts</button>
						<button class="btn quiet" onclick={() => act((b) => b.hostRule(game.id, h.id, 'fail'))}>Doesn't count</button>
						{#if h.judge?.sensitive}<button class="btn quiet danger" onclick={() => act((b) => b.removePhoto(game.id, h.id))}>Remove photo</button>{/if}
					</div>
				</section>
			{/if}

			<nav class="tabs" aria-label="Game views">
				{#each (game.occasion === 'solo' ? [['prompts', 'Places'], ['feed', 'Photos'], ['map', 'Map']] : [['prompts', 'Prompts'], ['feed', 'Feed'], ['map', 'Map'], ['scores', 'Scores']]) as [id, label] (id)}
					<button aria-pressed={tab === id} onclick={() => (tab = id as typeof tab)}>{label}</button>
				{/each}
			</nav>

			{#if tab === 'prompts'}
				{#if !playing}
					<p class="notice">Photos show up in the feed and on the map.</p>
					{@render comingUp()}
				{:else if game.occasion === 'road_trip' && passenger !== true}
					<section class="panel stack">
						<h2>Are you a passenger?</h2>
						<p class="muted">Prompts are for passengers only.</p>
						<div class="row">
							<button class="btn" onclick={() => setPassenger(true)}>I'm a passenger</button>
							<button class="btn quiet" onclick={() => setPassenger(false)}>I'm driving</button>
						</div>
						{#if passenger === false}<p class="notice">Prompts are hidden while you drive.</p>{/if}
					</section>
				{:else}
					<ol class="prompts">
						{#each openPrompts as p (p.id)}
							{const st = $derived(statusOf(p))}
							<li>
								<button class={['pcard', { 'done': st === 'pass' }]} onclick={() => (shooting = p)}>
									<span class="ptext">{p.text}</span>
									<span class="pmeta">
										<span class="tag">{p.points} pts</span>
										{#if p.place}<span class="tag">{isMystery(p) && st !== 'pass' ? placeLabel(p) : `${isRoutePrompt(p) ? 'Drive' : 'Near'} · ${p.place.name}`}</span>{/if}
										{#if p.lastCall}<span class="tag strong">{game.drops ? 'Final drop · 2×' : 'Last call · 2×'}</span>{/if}
										{#if bonusTag(p)}<span class="tag bonus">{bonusTag(p)}</span>{/if}
										{#if p.involvesPeople}<span class="tag">Ask first</span>{/if}
										{#if p.duo && game.players === 'two'}<span class="tag">Self-timer</span>{/if}
										{#if st === 'pass'}<span class="tag strong">Counted</span>{:else if st === 'voting'}<span class="tag">Vote</span>{:else if st === 'judging'}<span class="tag">Judging</span>{:else if st === 'host'}<span class="tag">Host call</span>{:else if st === 'fail'}<span class="tag">Try again</span>{/if}
									</span>
								</button>
								{#if st === 'pass' && p.fact}
									<p class="fact small"><strong>Did you know?</strong> {p.fact.text} <span class="muted">{#if p.fact.url}<a href={p.fact.url} target="_blank" rel="noopener">{p.fact.source}</a>{:else}{p.fact.source}{/if}</span></p>
								{/if}
							</li>
						{/each}
					</ol>
					{@render comingUp()}
					<div class="row">
						<button class="btn small quiet" onclick={() => { myPreset = session.player?.preset ?? 'none'; showPreset = !showPreset; }}>Photo look</button>
					</div>
					{#if showPreset}
						<div class="panel stack">
							<PresetPicker bind:value={myPreset} />
							<button class="btn small" onclick={() => { showPreset = false; void act((b) => b.setPreset(game.id, meId!, myPreset)); }}>Save look</button>
						</div>
					{/if}
				{/if}
			{:else if tab === 'feed'}
				{#if !feed.length}<p class="muted">No photos yet.</p>{/if}
				<div class="grid">
					{#each feed as p (p.id)}
						<div class="feeditem">
							<InstantPrint src={session.url(p)} caption={session.promptText(p.promptId)} by={session.nickname(p.playerId)} stamp={stampFor(p)} status={p.status} width="100%" tilt={tilt(p.id)} {...veilFor(viewOf(p))} shareable={p.status === 'pass'} />
							{#if p.placeCheck === 'out'}<p class="reason small">Too far from the place.</p>{/if}
							{#if p.status === 'pass' && p.playerId !== meId && !p.hostRuling && playing && game.hostPlays && game.judging !== 'votes'}
								<button class="btn small quiet" onclick={() => act((b) => b.challenge(game.id, p.id, meId!))}>Challenge</button>
							{/if}
						</div>
					{/each}
				</div>
			{:else if tab === 'map'}
				<MapView photos={mappable} sensitiveFor={(p) => viewOf(p) !== 'show'} destination={game.destination} route={game.route} targets={game.occasion === 'solo' ? game.prompts.filter((p) => p.place).map((p) => ({ name: placeLabel(p, statusOf(p) === 'pass'), lat: p.place!.lat, lng: p.place!.lng, found: statusOf(p) === 'pass' })) : []} urlFor={(p) => session.url(p)} captionFor={(p) => session.promptText(p.promptId)} byFor={(p) => session.nickname(p.playerId)} />
			{:else}
				<table class="scores on-card">
					<thead><tr><th>{game.allowTeams ? 'Team or player' : 'Player'}</th><th>Done</th><th>Points</th></tr></thead>
					<tbody>
						{#each session.scores as r, i (r.playerId)}
							<tr class={{ me: r.playerId === meId || (!!meId && !!r.members?.includes(meId)) }}><td>{i + 1}. {r.nickname}</td><td>{r.completed}</td><td><strong>{r.total}</strong>{#if r.firstBonus}<span class="small muted"> (+{r.firstBonus} first)</span>{/if}</td></tr>
						{/each}
					</tbody>
				</table>
			{/if}

			{#if session.isHost}
				<div class="hostbar">
					<button class="btn ghost block" onclick={() => act(async (b) => { await b.end(game.id); if (game.occasion === 'solo') await b.finish(game.id); })}>{game.occasion === 'solo' ? 'Finish exploring' : 'End the game'}</button>
				</div>
			{/if}
		{/if}
	</main>

	{#if shooting}
		<CaptureSheet {session} prompt={shooting} onclose={(posted) => { shooting = null; if (posted) tab = 'feed'; }} />
	{/if}
{/if}

<style>
	.top .title {
		margin: 0;
		font-size: 1.625rem;
	}
	.progress {
		display: grid;
		gap: 8px;
	}
	.progress .bar {
		height: 8px;
		border-radius: 999px;
		background: var(--bg2);
		overflow: hidden;
	}
	.progress .bar span {
		display: block;
		height: 100%;
		background: var(--accent);
	}
	.fact {
		margin: 8px 4px 0;
	}
	.clock {
		font: 700 1.375rem var(--body-font);
		background: var(--bg2);
		padding: 6px 12px;
		border-radius: 12px;
		font-variant-numeric: tabular-nums;
	}
	.clock.low {
		background: var(--danger);
		color: #fff;
	}
	.lobby {
		text-align: center;
		justify-items: center;
	}
	.code {
		font: 800 min(3rem, 13vw) var(--body-font);
		letter-spacing: 0.18em;
		margin: 0;
	}
	.qr {
		border-radius: 12px;
		background: #fff;
		padding: 6px;
	}
	.players {
		list-style: none;
		padding: 0;
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		justify-content: center;
	}
	.players li {
		background: color-mix(in srgb, var(--card-ink) 8%, transparent);
		padding: 6px 12px;
		border-radius: 999px;
		font-weight: 600;
	}
	.players .badge {
		margin-left: 6px;
	}
	.tabs {
		position: sticky;
		top: calc(8px + var(--safe-t));
		z-index: 5;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
		grid-auto-flow: column;
		gap: 4px;
		/* solid, with a ring of page color so cards scroll cleanly under it */
		background: var(--bg2);
		box-shadow: 0 0 0 8px var(--bg);
		padding: 4px;
		border-radius: 14px;
	}
	.tabs button {
		border: 0;
		border-radius: 10px;
		min-height: 44px;
		background: transparent;
		color: var(--ink);
		font: 600 min(0.9375rem, 3.9vw) var(--body-font);
		padding: 0 2px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.tabs button[aria-pressed='true'] {
		background: var(--card);
		color: var(--card-ink);
		box-shadow: var(--shadow);
	}
	.upcoming {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: 8px;
	}
	.upcoming li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 10px;
		align-items: center;
	}
	.upcoming li > span:nth-child(2) {
		display: grid;
	}
	.prompts {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 12px;
	}
	.pcard {
		width: 100%;
		text-align: left;
		border: 0;
		border-radius: var(--radius);
		background: var(--card);
		color: var(--card-ink);
		padding: 16px 20px;
		display: grid;
		gap: 10px;
		box-shadow: var(--shadow);
		cursor: pointer;
		font: inherit;
	}
	.pcard.done {
		box-shadow: inset 0 0 0 1.5px var(--ok), var(--shadow);
	}
	.ptext {
		font-size: 1.0625rem;
		font-weight: 600;
		line-height: 1.3;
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
	.tag.strong {
		background: var(--accent);
		color: var(--accent-ink);
	}
	.pmeta {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 24px 16px;
	}
	.reason {
		margin: 8px 0 0;
		color: var(--muted);
	}
	.vote {
		justify-items: center;
		text-align: center;
	}
	.fav {
		position: relative;
	}
	.fav.picked :global(.print) {
		outline: 4px solid var(--accent);
	}
	.star {
		position: absolute;
		top: 6px;
		right: 6px;
		background: var(--accent);
		color: var(--accent-ink);
		font-weight: 800;
		font-size: 0.75rem;
		padding: 3px 8px;
		border-radius: 999px;
	}
	.countdown {
		margin: 0;
		font-size: 2.5rem;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		line-height: 1;
	}
	.tag.bonus {
		background: var(--accent);
		color: var(--on-accent, #fff);
	}
	.scores {
		width: 100%;
		border-collapse: collapse;
		background: var(--card);
		color: var(--card-ink);
		border-radius: var(--radius);
		overflow: hidden;
	}
	.scores th,
	.scores td {
		padding: 12px;
		text-align: left;
		border-bottom: 1px solid var(--line);
	}
	.scores tr.me td {
		background: var(--accent-soft);
	}
	.hostbar {
		padding-top: 8px;
	}
</style>
