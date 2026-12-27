<script lang="ts">
	// The payoff: winners, the host's recap lines, prints on a table, and the map.
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import InstantPrint from '$lib/components/InstantPrint.svelte';
	import MapView from '$lib/components/MapView.svelte';
	import { getCharacter } from '$lib/content/characters';
	import { photoView, veilFor } from '$lib/game/rules';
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
	const blurFor = (p: Photo) => !!game && photoView(p, game, session.playerId, session.isHost) !== 'show';
	const veil = (p: Photo) => (game ? veilFor(photoView(p, game, session.playerId, session.isHost)) : { sensitive: false, checking: false });
	const favCount = (id: string) => s?.favorites.filter((f) => f.photoId === id).length ?? 0;
	const topPhoto = $derived(passed.length ? [...passed].sort((a, b) => favCount(b.id) - favCount(a.id))[0] : null);
	// share the best few through the phone's share sheet; blurred ones go along only after a tap to show them
	const shareSet = $derived([...passed].sort((a, b) => favCount(b.id) - favCount(a.id)).slice(0, 6));
	const blurredInSet = $derived(shareSet.filter((p) => blurFor(p)).length);
	let askBlurred = $state(false);
	let sharingBest = $state(false);
	let shareBestNote = $state('');
	async function shareBest(includeBlurred?: boolean) {
		if (blurredInSet && includeBlurred === undefined) {
			askBlurred = true;
			return;
		}
		askBlurred = false;
		const list = includeBlurred ? shareSet : shareSet.filter((p) => !blurFor(p));
		if (!list.length) return;
		sharingBest = true;
		const { sharePhotos } = await import('$lib/photo/share');
		const out = await sharePhotos(list.map((p) => ({ url: session.url(p, showOriginal), caption: session.promptText(p.promptId) })), `Our Snap Scramble: ${game?.title ?? 'photo hunt'}`);
		sharingBest = false;
		shareBestNote = out === 'downloaded' ? 'Saved to your downloads.' : out === 'failed' ? "These photos couldn't be shared. Try again." : '';
	}
	const recapLines = $derived(s ? s.lines.filter((l) => l.event === 'recap') : []);
	const podium = $derived(session.scores.slice(0, 3));
	const foundPlaces = $derived(game && s ? game.prompts.filter((p) => s.photos.some((ph) => ph.promptId === p.id && ph.status === 'pass')) : []);
	const tilt = (id: string) => ((id.charCodeAt(id.length - 1) % 9) - 4) * 1.5;
	const minutes = $derived(game?.startedAt && game?.endedAt ? Math.round((game.endedAt - game.startedAt) / 60000) : null);
</script>

<svelte:head><title>{game ? `Recap · ${game.title}` : 'Recap · Snap Scramble'}</title></svelte:head>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (open = null)} />

{#if session.loading}
	<main class="wrap"><p>Developing the prints…</p></main>
{:else if !s || !game}
	<main class="wrap stack"><h1>Recap not found</h1><a class="btn" href={resolve('/')}>Home</a></main>
{:else}
	<main class="wrap stack">
		<p class="muted small">{game.title}{minutes ? ` · ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}` : ''} · {passed.length} photos</p>
		{#if game.occasion === 'solo'}
			<h1>Tour complete</h1>
			<p class="lead">You found {foundPlaces.length} of {game.prompts.length} places.</p>
			{#if foundPlaces.some((p) => p.fact)}
				<section class="panel stack">
					<h2>What you learned</h2>
					<ul class="plain stack tight">
						{#each foundPlaces.filter((p) => p.fact) as p (p.id)}
							<li><strong>{p.place?.name ?? p.text}</strong> {p.fact!.text} <span class="muted small">{#if p.fact!.url}<a href={p.fact!.url} target="_blank" rel="noopener">{p.fact!.source}</a>{:else}{p.fact!.source}{/if}</span></li>
						{/each}
					</ul>
				</section>
			{/if}
		{:else}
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
		{/if}

		{#if recapLines.length}
			<section class="panel">
				<p class="muted small">{getCharacter(game.characterId).name}</p>
				{#each recapLines.flatMap((l) => l.text.split('\n').map((t, i) => ({ key: `${l.id}-${i}`, t }))) as r (r.key)}<p class="line">{r.t}</p>{/each}
				{#if game.occasion === 'night_out' || game.rating === '21plus'}<p><strong>Ride home first.</strong> Book a ride or pick a driver.</p>{/if}
			</section>
		{/if}

		{#if topPhoto}
			<section class="stack center">
				<h2>Crowd favorite</h2>
				<InstantPrint src={session.url(topPhoto, showOriginal)} caption={session.promptText(topPhoto.promptId)} by={session.nickname(topPhoto.playerId)} stamp={topPhoto.placeName ?? ''} width={280} tilt={-2} {...veil(topPhoto)} shareable />
			</section>
		{/if}

		<section class="stack">
			<div class="spread">
				<h2>All photos</h2>
				<label class="check small"><input type="checkbox" bind:checked={showOriginal} /> <span>Originals</span></label>
			</div>
			{#if shareSet.length}
				<div class="row">
					<button class="btn small" onclick={() => shareBest()} disabled={sharingBest}>{sharingBest ? 'Getting them ready…' : `Share the best ${shareSet.length === 1 ? 'photo' : `${shareSet.length}`}`}</button>
					{#if shareBestNote}<span class="small muted" role="status">{shareBestNote}</span>{/if}
				</div>
				{#if askBlurred}
					<div class="panel stack tight" role="group" aria-label="Blurred photos">
						<p class="small">{blurredInSet === 1 ? '1 of these photos is blurred' : `${blurredInSet} of these photos are blurred`}. Include {blurredInSet === 1 ? 'it' : 'them'} unblurred?</p>
						<div class="row">
							<button class="btn small" onclick={() => shareBest(true)}>Show and include</button>
							<button class="btn small quiet" onclick={() => shareBest(false)}>Leave {blurredInSet === 1 ? 'it' : 'them'} out</button>
						</div>
					</div>
				{/if}
			{/if}
			<div class="table">
				{#each passed as p (p.id)}
					<InstantPrint src={session.url(p, showOriginal)} caption={session.promptText(p.promptId)} by={session.nickname(p.playerId)} width="100%" tilt={tilt(p.id)} onclick={() => (open = p)} {...veil(p)} />
				{/each}
			</div>
		</section>

		<section class="stack">
			<h2>{game.occasion === 'weekend' ? 'Where everyone was' : game.occasion === 'solo' ? 'Your map' : 'Where you went'}</h2>
			<MapView photos={passed} sensitiveFor={blurFor} destination={game.destination} route={game.route} targets={game.occasion === 'solo' ? game.prompts.filter((p) => p.place).map((p) => ({ name: p.place!.name, lat: p.place!.lat, lng: p.place!.lng, found: foundPlaces.some((f) => f.id === p.id) })) : []} urlFor={(p) => session.url(p, showOriginal)} captionFor={(p) => session.promptText(p.promptId)} byFor={(p) => session.nickname(p.playerId)} height={420} />
		</section>

		<a class="btn block" href={resolve('/')}>Play again</a>
	</main>

	{#if open}
		<div class="viewer" role="dialog" aria-modal="true" aria-label="Photo">
			<InstantPrint src={session.url(open, showOriginal)} caption={session.promptText(open.promptId)} by={session.nickname(open.playerId)} stamp={open.placeName ?? ''} width="min(86vw, 420px)" {...veil(open)} shareable />
			<p class="small">Press and hold to save.</p>
			<button class="btn" onclick={() => (open = null)} {@attach (el) => el.focus()}>Close</button>
		</div>
	{/if}
{/if}

<style>
	.podium {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 12px;
		align-items: end;
	}
	.place {
		overflow-wrap: anywhere;
		background: var(--card);
		color: var(--card-ink);
		border-radius: var(--radius);
		padding: 16px 8px;
		display: grid;
		gap: 4px;
		box-shadow: var(--shadow);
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
		font: var(--display-weight) 2rem var(--display-font);
		letter-spacing: var(--display-spacing);
	}
	.line {
		font-size: 1.0625rem;
		font-weight: 500;
		margin: 0 0 8px;
	}
	.center {
		justify-items: center;
		display: grid;
	}
	.table {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 24px 16px;
	}
	.viewer {
		position: fixed;
		inset: 0;
		z-index: 60;
		background: rgba(0, 0, 0, 0.8);
		display: grid;
		place-items: center;
		align-content: center;
		gap: 16px;
		padding: 20px;
		color: #fff;
	}
</style>
