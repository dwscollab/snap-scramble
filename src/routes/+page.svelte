<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { ui } from '$lib/ui/theme.svelte';
	import { isMock } from '$lib/services/env';
	import type { GameSnapshot } from '$lib/game/types';

	let code = $state('');
	let recent = $state<{ id: string; title: string; status: string }[]>([]);

	onMount(() => {
		ui.setOccasion(null);
		// Mock mode: games this phone has played (real accounts get a history page later).
		if (!isMock) return;
		try {
			const out: { id: string; title: string; status: string; at: number }[] = [];
			for (let i = 0; i < localStorage.length; i++) {
				const k = localStorage.key(i)!;
				if (!k.startsWith('snap:game:')) continue;
				const s = JSON.parse(localStorage.getItem(k)!) as GameSnapshot;
				out.push({ id: s.game.id, title: s.game.title, status: s.game.status, at: s.game.createdAt });
			}
			recent = out.sort((a, b) => b.at - a.at).slice(0, 5);
		} catch {
			/* storage unavailable */
		}
	});

	function join(e: SubmitEvent) {
		e.preventDefault();
		const c = code.trim().toUpperCase();
		if (c.length === 5) goto(resolve('/join/[code]', { code: c }));
	}
</script>

<svelte:head><title>Snap Scramble</title></svelte:head>

<main class="wrap home">
	<header class="top">
		{#if ui.afterDark}
			<p class="eyebrow"><span class="dot" aria-hidden="true"></span>After Dark</p>
			<h1>Snap <em>Scramble</em></h1>
			<p class="lead">Dares, last calls and a camera. Bring the crew.</p>
		{:else}
			<span class="mark" aria-hidden="true"></span>
			<h1>Snap<br />Scramble</h1>
			<p class="lead">Photo hunts for road trips, parties and nights out.</p>
		{/if}
	</header>

	<div class={["actions", { panel: ui.afterDark }]}>
		<a class="btn block big" href={resolve('/host/new')}>Host a game</a>
		<form class="join" onsubmit={join}>
			<label class={["field", { "sr-only": ui.afterDark }]} for="code"><span>Have a code?</span></label>
			<div class="row nowrap">
				<input id="code" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" maxlength="5" placeholder={ui.afterDark ? 'CODE' : 'ABCDE'} bind:value={code} />
				<button class="btn ghost" type="submit" disabled={code.trim().length !== 5}>Join</button>
			</div>
		</form>
	</div>

	{#if recent.length}
		<section class="recent stack tight">
			<h3>On this phone</h3>
			{#each recent as g (g.id)}
				<a class="panel spread game" href={g.status === 'ended' ? resolve('/game/[id]/recap', { id: g.id }) : resolve('/game/[id]', { id: g.id })}>
					<span>{g.title}</span>
					<span class="badge">{g.status === 'ended' ? 'Recap' : g.status === 'lobby' ? 'Lobby' : 'Playing'}</span>
				</a>
			{/each}
		</section>
	{/if}

	{#if ui.afterDark}
		<p class="adult muted small">21+ · <button class="linkbtn" onclick={() => ui.leaveAfterDark()}>Leave After Dark</button></p>
	{/if}
</main>

<style>
	.home {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		gap: 24px;
		padding-top: calc(56px + var(--safe-t));
		padding-bottom: calc(32px + var(--safe-b));
	}
	.top {
		display: flex;
		flex-direction: column;
		gap: 12px;
		flex: 1 0 auto;
	}
	.mark {
		width: 36px;
		height: 36px;
		border-radius: 9px;
		background: var(--accent);
		margin-bottom: 4px;
	}
	.eyebrow {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 0;
		font-size: 0.8125rem;
		font-weight: 600;
		letter-spacing: 0.15em;
		text-transform: uppercase;
		color: var(--accent);
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--accent);
	}
	h1 {
		/* Capped by screen width so "Scramble" never breaks, even with large text. */
		font-size: min(3rem, 13vw);
		line-height: 1.02;
		margin: 0;
	}
	h1 em {
		color: var(--accent);
	}
	.lead {
		font-size: 1.0625rem;
		max-width: 30ch;
		color: var(--muted);
		margin: 0;
	}
	:global([data-afterdark='on']) .lead {
		font-weight: 300;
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
		letter-spacing: 0.25em;
		font-weight: 700;
	}
	.game {
		text-decoration: none;
		padding: 16px 20px;
	}
	.recent h3 {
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
</style>
