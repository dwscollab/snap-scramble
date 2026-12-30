<script lang="ts">
	import { goto } from '$app/navigation';
	import { trackGame } from '$lib/analytics';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import PresetPicker from '$lib/components/PresetPicker.svelte';
	import EmailSignIn from '$lib/components/EmailSignIn.svelte';
	import { occasions, ratingLabels } from '$lib/game/config';
	import type { PresetId } from '$lib/game/types';
	import { backend, me, type GameSummary } from '$lib/services/backend';
	import { services } from '$lib/services/env';
	import { ui } from '$lib/ui/theme.svelte';

	const code = $derived((page.params.code ?? '').toUpperCase());
	let summary = $state<GameSummary | null>(null);
	let loading = $state(true);
	let nickname = $state('');
	let preset = $state<PresetId>('instant');
	let consent = $state(false);
	let error = $state<string | null>(null);
	let joining = $state(false);
	let already = $state<string | null>(null);
	let needsSignIn = $state(false);

	const adult = $derived(summary?.rating === '18plus' || summary?.rating === '21plus');

	onMount(async () => {
		try {
			summary = await (await backend()).findByCode(code);
			if (summary) {
				ui.setOccasion(summary.occasion);
				already = me.get(summary.gameId);
				const adultGame = summary.rating === '18plus' || summary.rating === '21plus';
				if (adultGame && services.backend === 'supabase') needsSignIn = !(await (await backend()).hostSession());
			}
		} catch (e) {
			error = e instanceof Error ? e.message : 'Could not look up that code';
		}
		loading = false;
	});

	async function join(e: SubmitEvent) {
		e.preventDefault();
		if (!summary) return;
		joining = true;
		error = null;
		try {
			const be = await backend();
			const { playerId } = await be.joinGame(summary.gameId, { nickname, preset, consent });
			me.set(summary.gameId, playerId);
			// a team link: join that team (straight on with the team lead's link, else ask the lead)
			const teamId = page.url.searchParams.get('team');
			if (teamId) {
				const invite = page.url.searchParams.get('invite') ?? undefined;
				await be.crew(summary.gameId, { action: 'team_request', teamId: teamId.slice(0, 40), invite: invite?.slice(0, 60) }, playerId).catch(() => {});
			}
			trackGame('player_joined');
			goto(resolve('/game/[id]', { id: summary.gameId }));
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not join';
			joining = false;
		}
	}
</script>

<svelte:head><title>Join {code} · Snap Scramble</title></svelte:head>

<main class="wrap stack">
	<a class="textlink" href={resolve('/')}>Back</a>
	{#if loading}
		<p>Looking up {code}…</p>
	{:else if !summary}
		<h1>No game found</h1>
		<p class="muted">Check the code with your host.</p>
	{:else if already}
		<h1>{summary.title}</h1>
		<p>You're already in this game.</p>
		<a class="btn block" href={resolve('/game/[id]', { id: summary.gameId })}>Continue</a>
	{:else}
		<h1>Join {summary.hostNickname}'s game</h1>
		<p class="muted">{summary.title} · {occasions.find((o) => o.id === summary!.occasion)?.label} · {ratingLabels[summary.rating]}</p>
		{#if needsSignIn}
			<EmailSignIn why="Adult games need every player signed in." onsignedin={() => (needsSignIn = false)} />
		{:else}
		<form class="panel stack" onsubmit={join}>
			<label class="field"><span>Your name</span><input type="text" maxlength="20" autocomplete="nickname" bind:value={nickname} placeholder="A nickname is fine" /></label>
			<div class="field"><span>Photo look</span><PresetPicker bind:value={preset} /></div>
			{#if adult}
				<label class="check">
					<input type="checkbox" bind:checked={consent} />
					<span>I'm {summary.rating === '21plus' ? '21' : '18'} or older. I know every photo is shared with everyone in this game.</span>
				</label>
			{/if}
			<button class="btn block" type="submit" disabled={!nickname.trim() || joining || (adult && !consent)}>{joining ? 'Joining…' : 'Join game'}</button>
			{#if error}<p class="notice" role="alert">{error}</p>{/if}
		</form>
		{/if}
	{/if}
</main>

<style>
</style>
