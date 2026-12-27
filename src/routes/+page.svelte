<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { ui } from '$lib/ui/theme.svelte';
	import AppMark from '$lib/components/AppMark.svelte';
	import { backend, type MyGame } from '$lib/services/backend';

	let code = $state('');
	// Your games: every game this account hosted or played in
	let games = $state<MyGame[]>([]);
	let guest = $state(false);
	let claimNote = $state<string | null>(null);
	let email = $state('');
	let sending = $state(false);
	let sent = $state(false);
	let showAll = $state(false);
	const recentGuestGames = $derived(games.filter((g) => g.role === 'player' && Date.now() - g.createdAt < 30 * 24 * 3600_000));
	const listed = $derived(showAll ? games : games.slice(0, 5));
	const occasionLabel: Record<string, string> = { road_trip: 'Road trip', party: 'Party', night_out: 'Night out', weekend: 'Weekend apart', solo: 'Solo explorer' };
	const when = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

	onMount(() => {
		ui.setOccasion(null);
		void (async () => {
			const be = await backend();
			try {
				// back from the sign-in email: move the guest's games to this account
				const moved = await be.finishClaim();
				if (moved !== null) claimNote = moved ? `Saved ${moved} ${moved === 1 ? 'game' : 'games'} to your account.` : 'Signed in. There were no new games to move.';
			} catch (err) {
				claimNote = err instanceof Error ? err.message : "Those games couldn't be moved. Try again.";
			}
			try {
				const r = await be.myGames();
				games = r.games;
				guest = r.guest;
			} catch {
				/* the list just stays empty */
			}
		})();
	});

	async function keepGames(e: SubmitEvent) {
		e.preventDefault();
		if (!email.trim()) return;
		sending = true;
		try {
			const be = await backend();
			await be.startClaim();
			await be.signInWithEmail(email.trim(), '/');
			sent = true;
		} catch (err) {
			claimNote = err instanceof Error ? err.message : "The email couldn't be sent. Try again.";
		}
		sending = false;
	}

	function join(e: SubmitEvent) {
		e.preventDefault();
		const c = code.trim().toUpperCase();
		if (c.length === 5) goto(resolve('/join/[code]', { code: c }));
	}
</script>

<svelte:head><title>Snap Scramble</title></svelte:head>

<main class="wrap home">
	<header class="top">
		<AppMark size={48} />
		{#if ui.afterDark}
			<p class="eyebrow">After Dark</p>
			<h1>Snap Scramble</h1>
			<p class="lead">Dares, last calls and a camera. Bring the crew.</p>
		{:else}
			<h1>Snap<br />Scramble</h1>
			<p class="lead">Photo hunts for road trips, parties and nights out.</p>
		{/if}
	</header>

	<div class={["actions", { panel: ui.afterDark }]}>
		<a class="btn block big" href={resolve('/host/new')}>Host a game</a>
		<form class="join" onsubmit={join}>
			<label class={["field", { "sr-only": ui.afterDark }]} for="code"><span>Have a code?</span></label>
			<div class="row nowrap">
				<input id="code" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" maxlength="5" placeholder="Game code" bind:value={code} />
				<button class="btn ghost" type="submit" disabled={code.trim().length !== 5}>Join</button>
			</div>
		</form>
	</div>

	{#if claimNote}<p class="notice" role="status">{claimNote}</p>{/if}

	{#if games.length}
		<section class="recent stack tight" aria-labelledby="your-games">
			<h2 id="your-games">Your games</h2>
			{#each listed as g (g.id)}
				<a class="panel spread game" href={g.status === 'ended' ? resolve('/game/[id]/recap', { id: g.id }) : resolve('/game/[id]', { id: g.id })}>
					<span class="gname"><span>{g.title}</span><span class="small muted">{occasionLabel[g.occasion] ?? g.occasion} · {when(g.createdAt)}{g.role === 'host' ? ' · hosted' : ''}</span></span>
					<span class="badge">{g.status === 'ended' ? 'Recap' : g.status === 'lobby' ? 'Lobby' : 'Playing'}</span>
				</a>
			{/each}
			{#if games.length > 5}<button class="linkbtn small" onclick={() => (showAll = !showAll)}>{showAll ? 'Show fewer' : `Show all ${games.length}`}</button>{/if}

			{#if guest && recentGuestGames.length}
				<div class="panel keep stack tight">
					{#if sent}
						<p role="status">Check your email for a sign-in link. Opening it saves these games to your account.</p>
					{:else}
						<p><strong>Keep your games.</strong> You're playing as a guest, so these games live on this phone only. Sign in with email within 30 days of a game to keep it on any phone.</p>
						<form class="row nowrap" onsubmit={keepGames}>
							<label class="sr-only" for="keep-email">Email</label>
							<input id="keep-email" type="email" autocomplete="email" placeholder="you@example.com" bind:value={email} required />
							<button class="btn" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Keep them'}</button>
						</form>
					{/if}
				</div>
			{/if}
		</section>
	{/if}

	{#if ui.afterDark}
		<p class="adult muted small">21+ · <button class="linkbtn" onclick={() => ui.leaveAfterDark()}>Leave After Dark</button></p>
	{/if}
</main>

<style>
	/* One compact block, centered on the screen: no stretch of empty space. */
	.home {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 32px;
		padding-top: calc(32px + var(--safe-t));
		padding-bottom: calc(32px + var(--safe-b));
	}
	.top {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.eyebrow {
		margin: 0;
		font-size: 0.9375rem;
		font-weight: 600;
		color: var(--accent);
	}
	h1 {
		/* Capped by screen width so "Scramble" never breaks, even with large text. */
		font-size: min(3rem, 13vw);
		line-height: 1.02;
		margin: 0;
	}
	.lead {
		font-size: 1.0625rem;
		max-width: 30ch;
		color: var(--muted);
		margin: 0;
	}
	.actions {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.join {
		display: flex;
		flex-direction: column;
	}
	.big {
		min-height: 56px;
		font-size: 1.0625rem;
	}
	.nowrap {
		flex-wrap: nowrap;
	}
	#code {
		text-transform: uppercase;
		letter-spacing: 0.08em;
		font-weight: 600;
	}
	#code::placeholder {
		text-transform: none;
		letter-spacing: 0;
		font-weight: 500;
	}
	.game {
		text-decoration: none;
		padding: 16px 20px;
	}
	.recent h2 {
		font-size: 0.9375rem;
		margin: 0;
	}
	.adult {
		text-align: center;
		margin: 0;
	}
	.linkbtn {
		background: none;
		border: 0;
		padding: 12px 4px;
		font: inherit;
		color: var(--accent);
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}
	.gname {
		display: grid;
		gap: 2px;
		min-width: 0;
	}
	.keep p {
		margin: 0;
	}
</style>
