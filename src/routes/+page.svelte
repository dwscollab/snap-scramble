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

<svelte:head><title>Snap Scramble</title></svelte:head>

<main class="wrap stack">
	<section class="hero">
		<h1>Snap Scramble</h1>
		<p class="lead">A photo scavenger hunt for road trips, parties and nights out. Every shot lands as an instant print on a map of where you went.</p>
		<div class="prints" aria-hidden="true">
			<InstantPrint decorative caption="A sign bigger than 100" by="Pip" tilt={-4} width={150}>
				{#snippet art()}
					<svg viewBox="0 0 100 100"><rect width="100" height="62" fill="#8fd0ec" /><rect y="62" width="100" height="38" fill="#4f8f52" /><rect x="47" y="40" width="6" height="45" fill="#6b6b6b" /><rect x="22" y="18" width="56" height="34" rx="4" fill="#fff" stroke="#1d1d1d" stroke-width="3" /><text x="50" y="44" text-anchor="middle" font-size="24" font-weight="800" fill="#1d1d1d" font-family="Rubik, sans-serif">120</text></svg>
				{/snippet}
			</InstantPrint>
			<InstantPrint decorative caption="Best goalie stance" by="Juno" tilt={3} width={150}>
				{#snippet art()}
					<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#dff1f7" /><rect y="70" width="100" height="30" fill="#c7e6f0" /><circle cx="50" cy="30" r="10" fill="#2b4a6f" /><rect x="38" y="40" width="24" height="28" rx="6" fill="#e2483d" /><rect x="26" y="66" width="14" height="22" rx="3" fill="#fff" stroke="#2b4a6f" stroke-width="2" /><rect x="60" y="66" width="14" height="22" rx="3" fill="#fff" stroke="#2b4a6f" stroke-width="2" /><path d="M70 44 L86 82 L74 84" fill="none" stroke="#7a4a1d" stroke-width="5" stroke-linecap="round" /><ellipse cx="30" cy="90" rx="7" ry="3" fill="#1d1d1d" /></svg>
				{/snippet}
			</InstantPrint>
		</div>
	</section>

	{#if ui.afterDark}
		<div class="notice" role="status">
			<strong>After Dark is on for this phone.</strong> Adult categories show up in setup until you turn it off. This prototype unlock is only a link, so anyone with it can turn it on.
			<button class="btn small quiet" onclick={() => ui.leaveAfterDark()}>Turn off</button>
		</div>
	{/if}

	<a class="btn block big" href={resolve('/host/new')}>Host a game</a>

	<form class="panel stack" onsubmit={join}>
		<label class="field" for="code"><span>Join with a code</span></label>
		<div class="row nowrap">
			<input id="code" aria-describedby="code-help" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" maxlength="5" placeholder="ABCDE" bind:value={code} />
			<button class="btn" type="submit" disabled={code.trim().length !== 5}>Join</button>
		</div>
		<p id="code-help" class="muted small">The 5-letter code is on the host's phone.</p>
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
		gap: 16px;
		justify-content: center;
		padding: 6px 0 4px;
		pointer-events: none;
	}
	h1 {
		/* Capped by screen width so "Scramble" never breaks, even with large text. */
		font-size: min(4.25rem, 15vw);
	}
	.lead {
		font-size: 1.1875rem;
		max-width: 32ch;
	}
	.big {
		min-height: 64px;
		font-size: 1.3125rem;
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
