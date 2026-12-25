<script lang="ts">
	// The payoff: winners, the host's recap lines, prints on a table, and the map.
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import InstantPrint from '$lib/components/InstantPrint.svelte';
	import MapView from '$lib/components/MapView.svelte';
	import { getCharacter } from '$lib/content/characters';
	import { photoView } from '$lib/game/rules';
	import { GameSession } from '$lib/game/session.svelte';
	import type { Photo } from '$lib/game/types';
	import { ui } from '$lib/ui/theme.svelte';

	const session = new GameSession(page.params.id!);
	const s = $derived(session.snapshot);
	const game = $derived(session.game);
	let showOriginal = $state(false);
	let open = $state<Photo | null>(null);

	onMount(() => {
		void session.start();
		return () => session.stop();
	});
	$effect(() => {
		if (game) ui.setOccasion(game.occasion);
	});
	// An adult game keeps its dark theme on every phone in it, whatever this phone's unlock says.
	$effect(() => {
		ui.gameAfterDark = !!game?.afterDark;
		return () => (ui.gameAfterDark = false);
	});

	// Sensitive photos stay in the wrap-up, blurred until tapped (hidden in family games unless the host kept them).
	const passed = $derived(s && game ? s.photos.filter((p) => p.status === 'pass' && photoView(p, game, session.playerId, session.isHost) !== 'hidden').sort((a, b) => a.createdAt - b.createdAt) : []);
	const blurFor = (p: Photo) => !!game && photoView(p, game, session.playerId, session.isHost) === 'blur';
	const favCount = (id: string) => s?.favorites.filter((f) => f.photoId === id).length ?? 0;
	const topPhoto = $derived(passed.length ? [...passed].sort((a, b) => favCount(b.id) - favCount(a.id))[0] : null);
	const recapLines = $derived(s ? s.lines.filter((l) => l.event === 'recap') : []);
	const podium = $derived(session.scores.slice(0, 3));
	const tilt = (id: string) => ((id.charCodeAt(id.length - 1) % 9) - 4) * 1.5;
	const minutes = $derived(game?.startedAt && game?.endedAt ? Math.round((game.endedAt - game.startedAt) / 60000) : null);
</script>

<svelte:head><title>{game ? `Recap · ${game.title}` : 'Recap · Snap Scramble'}</title></svelte:head>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (open = null)} />

{#if session.loading}
	<main class="wrap"><p>Developing the prints…</p></main>
{:else if !s || !game}
	<main class="wrap stack"><h1>Recap not found</h1><a class="btn" href={resolve('/')}>Back to start</a></main>
{:else}
	<main class="wrap stack">
		<p class="muted small">{game.title}{minutes ? ` · ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}` : ''} · {passed.length} photos</p>
		<h1>{podium[0] ? `${podium[0].nickname} wins!` : 'Hunt complete'}</h1>

		<section class="podium">
			{#each podium as r, i (r.playerId)}
				<div class="place p{i + 1}">
					<span class="n">{i + 1}</span>
					<strong>{r.nickname}</strong>
					<span>{r.total} pts</span>
					{#if r.favoriteVotes}<span class="small">{r.favoriteVotes} favorite {r.favoriteVotes === 1 ? 'vote' : 'votes'}</span>{/if}
				</div>
			{/each}
		</section>

		{#if recapLines.length}
			<section class="panel">
				<p class="muted small">{getCharacter(game.characterId).name}</p>
				{#each recapLines as l (l.id)}<p class="line">{l.text}</p>{/each}
				{#if game.occasion === 'night_out' || game.rating === '21plus'}<p><strong>Ride home first.</strong> Book a ride or pick a driver before anyone heads out.</p>{/if}
			</section>
		{/if}

		{#if topPhoto}
			<section class="stack center">
				<h2>Crowd favorite</h2>
				<InstantPrint src={session.url(topPhoto, showOriginal)} caption={session.promptText(topPhoto.promptId)} by={session.nickname(topPhoto.playerId)} stamp={topPhoto.placeName ?? ''} width={280} tilt={-2} sensitive={blurFor(topPhoto)} />
			</section>
		{/if}

		<section class="stack">
			<div class="spread">
				<h2>The table</h2>
				<label class="check small"><input type="checkbox" bind:checked={showOriginal} /> <span>Show without filters</span></label>
			</div>
			<div class="table">
				{#each passed as p (p.id)}
					<InstantPrint src={session.url(p, showOriginal)} caption={session.promptText(p.promptId)} by={session.nickname(p.playerId)} width="100%" tilt={tilt(p.id)} onclick={() => (open = p)} sensitive={photoView(p, game, session.playerId, session.isHost) === 'blur'} />
				{/each}
			</div>
		</section>

		<section class="stack">
			<h2>Where you went</h2>
			<MapView photos={passed} sensitiveFor={blurFor} destination={game.destination} route={game.route} urlFor={(p) => session.url(p, showOriginal)} captionFor={(p) => session.promptText(p.promptId)} byFor={(p) => session.nickname(p.playerId)} height={420} />
		</section>

		<p class="muted small">Photos stay private to this game. In the full version, players who opt in get a private gallery link by email, and games are deleted after a year.</p>
		<a class="btn block" href={resolve('/')}>Play again</a>
	</main>

	{#if open}
		<div class="viewer" role="dialog" aria-modal="true" aria-label="Photo">
			<InstantPrint src={session.url(open, showOriginal)} caption={session.promptText(open.promptId)} by={session.nickname(open.playerId)} stamp={open.placeName ?? ''} width="min(86vw, 420px)" sensitive={photoView(open, game, session.playerId, session.isHost) === 'blur'} />
			<p class="small">Press and hold the photo to save it.</p>
			<button class="btn" onclick={() => (open = null)} {@attach (el) => el.focus()}>Close</button>
		</div>
	{/if}
{/if}

<style>
	.podium {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
		align-items: end;
	}
	.place {
		overflow-wrap: anywhere;
		background: var(--card);
		color: var(--card-ink);
		border-radius: 14px;
		padding: 12px 8px;
		display: grid;
		gap: 2px;
		text-align: center;
	}
	.place.p1 {
		order: 2;
		padding-top: 26px;
		background: var(--accent);
		color: var(--accent-ink);
	}
	.place.p2 {
		order: 1;
	}
	.place.p3 {
		order: 3;
	}
	.n {
		font: 800 1.75rem Rubik, sans-serif;
	}
	.line {
		font-size: 1.1875rem;
		font-weight: 600;
		margin: 0 0 6px;
	}
	.center {
		justify-items: center;
		display: grid;
	}
	.table {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 22px 16px;
		padding: 18px 12px;
		border-radius: var(--radius);
		background:
			repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.04) 0 2px, transparent 2px 40px),
			color-mix(in srgb, #8a5a35 70%, var(--bg));
	}
	.viewer {
		position: fixed;
		inset: 0;
		z-index: 60;
		background: rgba(0, 0, 0, 0.8);
		display: grid;
		place-items: center;
		align-content: center;
		gap: 14px;
		padding: 20px;
		color: #fff;
	}
</style>
