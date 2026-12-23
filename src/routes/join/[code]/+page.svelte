<script lang="ts">
	import { goto } from '$app/navigation';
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
	let preset = $state<PresetId>('warm');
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
			const { playerId } = await (await backend()).joinGame(summary.gameId, { nickname, preset, consent });
			me.set(summary.gameId, playerId);
			goto(resolve('/game/[id]', { id: summary.gameId }));
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not join';
			joining = false;
		}
	}
</script>

<main class="wrap stack">
	<a class="small muted" href={resolve('/')}>Back</a>
	{#if loading}
		<p>Looking up {code}…</p>
	{:else if !summary}
		<h1>No game found</h1>
		<p class="muted">Check the code with your host. {services.backend === 'mock' ? 'In local mode, games only exist on the phone that created them.' : ''}</p>
	{:else if already}
		<h1>{summary.title}</h1>
		<p>You're already in this game.</p>
		<a class="btn block" href={resolve('/game/[id]', { id: summary.gameId })}>Continue</a>
	{:else}
		<h1>Join {summary.hostNickname}'s hunt</h1>
		<p class="muted">{summary.title} · {occasions.find((o) => o.id === summary!.occasion)?.label} · {ratingLabels[summary.rating]}</p>
		{#if needsSignIn}
			<EmailSignIn why="Adult games need every player signed in." onsignedin={() => (needsSignIn = false)} />
		{:else}
		<form class="panel stack" onsubmit={join}>
			<label class="field"><span>Nickname</span><input type="text" maxlength="20" autocomplete="nickname" bind:value={nickname} placeholder="No real names needed" /></label>
			<div class="field"><span>Your photo look (you can change it later)</span><PresetPicker bind:value={preset} /></div>
			{#if adult}
				<label class="check">
					<input type="checkbox" bind:checked={consent} />
					<span>I'm {summary.rating === '21plus' ? '21' : '18'} or older, and I understand every photo in this game is shared with everyone in it. Screenshots can't be blocked.</span>
				</label>
			{/if}
			<button class="btn block" type="submit" disabled={!nickname.trim() || joining || (adult && !consent)}>{joining ? 'Joining…' : 'Join game'}</button>
			{#if error}<p class="notice" role="alert">{error}</p>{/if}
		</form>
		{/if}
	{/if}
</main>

<style>
	.check {
		display: flex;
		gap: 10px;
		align-items: flex-start;
		font-size: 15px;
	}
	.check input {
		width: 24px;
		height: 24px;
		flex: none;
		accent-color: var(--accent);
	}
</style>
