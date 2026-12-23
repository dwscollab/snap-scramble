<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import InstantPrint from '$lib/components/InstantPrint.svelte';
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

<main class="wrap stack">
	<section class="hero">
		<div class="prints" aria-hidden="true">
			<InstantPrint caption="A sign bigger than 100" by="Pip" tilt={-7} width={150} />
			<InstantPrint caption="Best goalie stance" by="Juno" tilt={5} width={150} />
		</div>
		<h1>Snap<br />Scramble</h1>
		<p class="lead">A photo scavenger hunt for road trips, parties and nights out. Every shot lands as an instant print on a map of where you went.</p>
	</section>

	{#if ui.afterDark}
		<div class="notice">
			<strong>After Dark is on.</strong> Adult categories show up in setup. This prototype unlock is only a link, so anyone with it can turn it on.
			<button class="btn small quiet" onclick={() => ui.leaveAfterDark()}>Turn off</button>
		</div>
	{/if}

	<a class="btn block big" href={resolve('/host/new')}>Host a game</a>

	<form class="panel stack" onsubmit={join}>
		<label class="field" for="code"><span>Join with a code</span></label>
		<div class="row nowrap">
			<input id="code" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" maxlength="5" placeholder="ABCDE" bind:value={code} />
			<button class="btn" type="submit" disabled={code.trim().length !== 5}>Join</button>
		</div>
	</form>

	{#if recent.length}
		<section class="stack">
			<h3>On this phone</h3>
			{#each recent as g (g.id)}
				<a class="panel spread game" href={g.status === 'ended' ? resolve('/game/[id]/recap', { id: g.id }) : resolve('/game/[id]', { id: g.id })}>
					<span>{g.title}</span>
					<span class="badge">{g.status === 'ended' ? 'Recap' : g.status === 'lobby' ? 'Lobby' : 'Playing'}</span>
				</a>
			{/each}
		</section>
	{/if}

	<p class="muted small">Works in Safari on iPhone and Chrome on Android. For the full-screen feel, use Share, then Add to Home Screen (iPhone), or the menu, then Install app (Android).</p>
</main>

<style>
	.hero {
		position: relative;
		padding-top: 8px;
	}
	.prints {
		display: flex;
		gap: 4px;
		justify-content: flex-end;
		margin-bottom: -40px;
		pointer-events: none;
	}
	h1 {
		font-size: clamp(46px, 14vw, 72px);
		position: relative;
	}
	.lead {
		font-size: 19px;
		max-width: 32ch;
	}
	.big {
		min-height: 64px;
		font-size: 21px;
	}
	.nowrap {
		flex-wrap: nowrap;
	}
	#code {
		text-transform: uppercase;
		letter-spacing: 0.2em;
		font-weight: 700;
	}
	.game {
		text-decoration: none;
	}
</style>
