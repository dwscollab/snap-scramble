<script lang="ts">
	import { goto } from '$app/navigation';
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
	import { occasions, ratingLabels, tuning } from '$lib/game/config';
	import { canFavorite, photoFor, photoView, timeLeftMs } from '$lib/game/rules';
	import { GameSession } from '$lib/game/session.svelte';
	import type { GamePrompt, Photo, PresetId } from '$lib/game/types';
	import { flush, onQueueChange } from '$lib/photo/queue';
	import { demoDrive, demoLocation } from '$lib/photo/location';
	import { isLocked, isRoutePrompt, kmAhead, milesLabel, shouldUnlock } from '$lib/game/route';
	import { nextWave, waveDueAt } from '$lib/game/waves';
	import { demoBuild, isMock } from '$lib/services/env';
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
		void flush();
		return () => {
			clearInterval(clock);
			offQueue();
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

	const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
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
		return photoFor(s, meId, prompt.id)?.status ?? null;
	}
</script>

{#snippet comingUp()}
	{#if game && game.status === 'live' && wave !== null}
		<section class="panel stack coming" aria-labelledby="wave-title">
			<h2 id="wave-title">{waveIsLast ? 'Last call is coming' : 'Next wave'}</h2>
			<p class="small">
				{waveSize} new {waveSize === 1 ? 'prompt' : 'prompts'}{waveIsLast ? ', worth double' : ''}
				{waveDue !== null && waveDue > now ? `in about ${Math.max(1, Math.ceil((waveDue - now) / 60000))} min.` : 'any moment now.'}
			</p>
			{#if session.isHost}<button class="btn small quiet" onclick={dropWaveNow}>Drop it now</button>{/if}
		</section>
	{/if}
	{#if game && locked.length}
		<section class="panel stack coming" aria-labelledby="coming-title">
			<h2 id="coming-title">Coming up on the drive</h2>
			<p class="muted small">
				{locked.length === 1 ? 'This prompt opens' : 'These prompts open'} when someone in the car gets within about {milesLabel(tuning.routeUnlockKm)}.
				{geoOff && !isMock ? (session.isHost ? 'Location is off on this phone, so you can open them by hand.' : 'Location is off on this phone. Another phone or the host can open them.') : ''}
			</p>
			<ol class="upcoming">
				{#each locked as p (p.id)}
					{const ahead = $derived(kmAhead(p, here, game.route))}
					<li>
						<span class="lock" aria-hidden="true">🔒</span>
						<span>
							<strong>Near {p.place?.name}</strong>
							<span class="small muted">{ahead === null ? `${milesLabel(p.alongKm ?? 0)} into the drive` : ahead < 1 ? 'opening any moment' : `about ${milesLabel(ahead)} ahead`} · {p.points} pts</span>
						</span>
						{#if session.isHost}<button class="btn small quiet" onclick={() => openNow(p)} aria-label="Open now: the prompt near {p.place?.name}">Open now</button>{/if}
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
		<a class="btn" href={resolve('/')}>Back to start</a>
	</main>
{:else}
	<main class="wrap stack">
		<header class="spread top">
			<div>
				<p class="muted small">{occasions.find((o) => o.id === game.occasion)?.label} · {ratingLabels[game.rating]} · code <strong>{game.code}</strong></p>
				<h1 class="title">{game.title}</h1>
			</div>
			{#if left !== null && game.status === 'live'}<span class={['clock', { 'low': left < 60_000 }]} role="timer" aria-label="Time left {Math.ceil(left / 60000)} minutes">{fmt(left)}</span>{/if}
		</header>

		<HostLineBanner lines={s.lines} characterId={game.characterId} />
		{#if alertMsg}<p class="notice" role="alert">{alertMsg} <button class="btn small quiet" onclick={() => (alertMsg = null)}>OK</button></p>{/if}
		{#if queued}<p class="notice">{queued} {queued === 1 ? 'photo is' : 'photos are'} waiting for signal and will upload on their own.</p>{/if}

		{#if !session.player && !session.isHost}
			<div class="panel stack">
				<p>You're not in this game on this phone yet.</p>
				<a class="btn" href={resolve('/join/[code]', { code: game.code })}>Join</a>
			</div>
		{:else if game.status === 'lobby'}
			<section class="panel stack lobby">
				<h2>Waiting room</h2>
				<p class="muted">Players join with code</p>
				<p class="code" aria-label="Join code {game.code.split('').join(' ')}">{game.code}</p>
				{#if qr}<img class="qr" src={qr} alt="QR code to join this game" width="200" height="200" />{/if}
				<ul class="players">
					{#each s.players as p (p.id)}<li>{p.nickname}{#if p.isHost}<span class="badge">host</span>{/if}{#if p.isBot}<span class="badge">simulated</span>{/if}</li>{/each}
				</ul>
				{#if isMock && session.isHost}
					<button class="btn quiet" onclick={() => act((b) => b.addDemoPlayers!(game.id, 3))} disabled={s.players.filter((p) => p.isBot).length >= 4}>Add 3 demo players</button>
					<p class="muted small">{demoBuild ? 'In this demo, other phones can\'t join.' : 'Local mode keeps the game on this phone.'} Demo players shoot drawn photos and vote, so you can see the whole game.</p>
				{/if}
				{#if session.isHost}
					<button class="btn block" onclick={() => act((b) => b.start(game.id))}>Start the hunt</button>
				{:else}
					<p class="muted">The host starts the hunt.</p>
				{/if}
				<p class="muted small">Host: {getCharacter(game.characterId).name}, {getCharacter(game.characterId).role.toLowerCase()}. {game.prompts.length} prompts{game.timerMinutes ? `, ${game.timerMinutes} minutes` : ', no timer'}.</p>
			</section>
		{:else if game.status === 'favorites'}
			<section class="stack">
				<h2>Pick your favorites</h2>
				<p class="muted">Tap up to {tuning.favoriteVotesPerPlayer} photos (not your own). Each favorite is worth {tuning.favoritePoints} points.</p>
				<div class="grid">
					{#each s.photos.filter((p) => p.status === 'pass') as p (p.id)}
						{const picked = $derived(myFavs.includes(p.id))}
						<div class={['fav', { picked }]}>
							<InstantPrint src={session.url(p)} caption={session.promptText(p.promptId)} by={session.nickname(p.playerId)} width="100%" tilt={tilt(p.id)} pressed={p.playerId === meId ? undefined : picked} onclick={meId && canFavorite(s, meId, p.id) ? () => act((b) => b.toggleFavorite(game.id, meId!, p.id)) : undefined}  sensitive={viewOf(p) === 'blur'} />
							{#if picked}<span class="star" aria-hidden="true">Favorite</span>{/if}
						</div>
					{/each}
				</div>
				{#if session.isHost}
					<button class="btn block" onclick={() => act((b) => b.finish(game.id))}>Show the recap</button>
				{:else}
					<p class="muted">The host opens the recap when everyone has picked.</p>
				{/if}
			</section>
		{:else}
			<!-- live -->
			{#if session.myVotes.length && playing}
				{const v = $derived(session.myVotes[0])}
				<section class="panel stack vote">
					<h2>Does this count?</h2>
					<InstantPrint src={session.url(v)} caption={session.promptText(v.promptId)} by={session.nickname(v.playerId)} width={220} sensitive={viewOf(v) === 'blur'} />
					{#if v.judge}<p class="muted small">{v.judge.reason}</p>{/if}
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
						<p class="muted small">The AI judge flagged nudity, so this one is yours to judge. It stays in the game, blurred{game.rating === 'family' || game.rating === 'teen' ? ', and other players don\'t see it until you decide' : ''}.</p>
					{:else if h.judge}<p class="muted small">{h.judge.reason}</p>{/if}
					{#if h.playerId === meId}<p class="muted small">This one is yours, so the group should decide. Pass the phone or count it generously.</p>{/if}
					<div class="row">
						<button class="btn" onclick={() => act((b) => b.hostRule(game.id, h.id, 'pass'))}>Counts</button>
						<button class="btn quiet" onclick={() => act((b) => b.hostRule(game.id, h.id, 'fail'))}>Doesn't count</button>
						{#if h.judge?.sensitive}<button class="btn quiet danger" onclick={() => act((b) => b.removePhoto(game.id, h.id))}>Remove photo</button>{/if}
					</div>
				</section>
			{/if}

			<nav class="tabs" aria-label="Game views">
				{#each [['prompts', 'Prompts'], ['feed', 'Feed'], ['map', 'Map'], ['scores', 'Scores']] as [id, label] (id)}
					<button aria-pressed={tab === id} onclick={() => (tab = id as typeof tab)}>{label}</button>
				{/each}
			</nav>

			{#if tab === 'prompts'}
				{#if !playing}
					<p class="notice">You're running this game. Players' photos show up in the feed and on the map.</p>
					{@render comingUp()}
				{:else if game.occasion === 'road_trip' && passenger !== true}
					<section class="panel stack">
						<h2>Are you a passenger?</h2>
						<p class="muted">Prompts are for passengers only. Drivers keep their eyes on the road.</p>
						<div class="row">
							<button class="btn" onclick={() => setPassenger(true)}>I'm a passenger</button>
							<button class="btn quiet" onclick={() => setPassenger(false)}>I'm driving</button>
						</div>
						{#if passenger === false}<p class="notice">Prompts are hidden while you drive. Play at the next stop or hand the phone to a passenger.</p>{/if}
					</section>
				{:else}
					<ol class="prompts">
						{#each openPrompts as p (p.id)}
							{const st = $derived(statusOf(p))}
							<li>
								<button class={['pcard', { 'done': st === 'pass' }]} onclick={() => (shooting = p)}>
									<span class="ptext">{p.text}</span>
									<span class="pmeta">
										<span class="badge">{p.points} pts</span>
										{#if p.place}<span class="badge">{isRoutePrompt(p) ? 'on the drive, near' : 'near'} {p.place.name}</span>{/if}
										{#if p.lastCall}<span class="badge accent">last call, double points</span>{/if}
										{#if p.involvesPeople}<span class="badge">ask first</span>{/if}
										{#if st === 'pass'}<span class="badge accent">counted</span>{:else if st === 'voting'}<span class="badge">vote</span>{:else if st === 'judging'}<span class="badge">judging</span>{:else if st === 'host'}<span class="badge">host call</span>{:else if st === 'fail'}<span class="badge">try again</span>{/if}
									</span>
								</button>
							</li>
						{/each}
					</ol>
					{@render comingUp()}
					<div class="row">
						<button class="btn small quiet" onclick={() => { myPreset = session.player?.preset ?? 'none'; showPreset = !showPreset; }}>My photo look</button>
					</div>
					{#if showPreset}
						<div class="panel stack">
							<PresetPicker bind:value={myPreset} />
							<button class="btn small" onclick={() => { showPreset = false; void act((b) => b.setPreset(game.id, meId!, myPreset)); }}>Save look</button>
						</div>
					{/if}
				{/if}
			{:else if tab === 'feed'}
				{#if !feed.length}<p class="muted">No photos yet. The first easy prompt is waiting.</p>{/if}
				<div class="grid">
					{#each feed as p (p.id)}
						<div class="feeditem">
							<InstantPrint src={session.url(p)} caption={session.promptText(p.promptId)} by={session.nickname(p.playerId)} stamp={stampFor(p)} status={p.status} width="100%" tilt={tilt(p.id)} sensitive={viewOf(p) === 'blur'} />
							{#if p.judge && p.status !== 'judging'}<p class="reason small">{p.judge.reason}</p>{/if}
							{#if p.placeCheck === 'out'}<p class="reason small">Taken too far from the place, so it doesn't count.</p>{/if}
							{#if p.status === 'pass' && p.playerId !== meId && !p.hostRuling && playing && game.judging !== 'votes'}
								<button class="btn small quiet" onclick={() => act((b) => b.challenge(game.id, p.id, meId!))}>Challenge</button>
							{/if}
						</div>
					{/each}
				</div>
			{:else if tab === 'map'}
				<MapView photos={mappable} sensitiveFor={(p) => viewOf(p) === 'blur'} destination={game.destination} route={game.route} urlFor={(p) => session.url(p)} captionFor={(p) => session.promptText(p.promptId)} byFor={(p) => session.nickname(p.playerId)} />
			{:else}
				<table class="scores on-card">
					<thead><tr><th>Player</th><th>Done</th><th>Points</th></tr></thead>
					<tbody>
						{#each session.scores as r, i (r.playerId)}
							<tr class={{ me: r.playerId === meId }}><td>{i + 1}. {r.nickname}</td><td>{r.completed}</td><td><strong>{r.total}</strong>{#if r.firstBonus}<span class="small muted"> (+{r.firstBonus} first)</span>{/if}</td></tr>
						{/each}
					</tbody>
				</table>
			{/if}

			{#if session.isHost}
				<div class="hostbar">
					<button class="btn danger block" onclick={() => act((b) => b.end(game.id))}>End the hunt and vote favorites</button>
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
	.clock {
		font: 800 1.625rem Rubik, sans-serif;
		background: rgba(0, 0, 0, 0.25);
		padding: 6px 12px;
		border-radius: 12px;
		font-variant-numeric: tabular-nums;
	}
	.clock.low {
		background: #fff;
		color: #8f1d17;
	}
	.lobby {
		text-align: center;
		justify-items: center;
	}
	.code {
		font: 800 min(3.25rem, 14vw) Rubik, sans-serif;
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
		top: calc(6px + var(--safe-t));
		z-index: 5;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(4.6em, 1fr));
		gap: 4px;
		/* solid, so the tab labels stay readable when the bar sits over light prompt cards */
		background: color-mix(in srgb, var(--bg) 72%, #000);
		box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
		padding: 4px;
		border-radius: 999px;
	}
	.tabs button {
		border: 0;
		border-radius: 999px;
		min-height: 44px;
		background: transparent;
		color: var(--ink);
		font: 700 0.9375rem Rubik, sans-serif;
	}
	.tabs button[aria-pressed='true'] {
		background: var(--accent);
		color: var(--accent-ink);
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
		gap: 10px;
	}
	.pcard {
		width: 100%;
		text-align: left;
		border: 0;
		border-radius: 14px;
		background: var(--paper);
		color: #222;
		padding: 12px 14px;
		display: grid;
		gap: 6px;
		box-shadow: var(--shadow);
		cursor: pointer;
		font: inherit;
	}
	.pcard.done {
		background: color-mix(in srgb, var(--paper) 82%, #7ee0a1);
	}
	.ptext {
		font-size: 1.1875rem;
		font-weight: 700;
		line-height: 1.2;
	}
	.pmeta {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 18px 14px;
	}
	.reason {
		margin: 6px 0 0;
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
		border-bottom: 1px solid color-mix(in srgb, var(--card-ink) 10%, transparent);
	}
	.scores tr.me td {
		background: color-mix(in srgb, var(--accent) 25%, transparent);
	}
	.hostbar {
		padding-top: 10px;
	}
</style>
