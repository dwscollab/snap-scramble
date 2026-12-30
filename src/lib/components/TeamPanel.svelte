<script lang="ts">
	// Teams: start one (you become its team lead), ask to join one, or play on your own.
	// The team lead approves requests; the lead's own link joins people straight onto the team.
	import type { CrewAction } from '$lib/game/crew';
	import { pendingFor, roleOf, teamMembers, teamOf } from '$lib/game/rules';
	import type { GameSnapshot } from '$lib/game/types';
	import type { Backend } from '$lib/services/backend';

	let {
		s,
		meId,
		act,
		link
	}: {
		s: GameSnapshot;
		meId: string;
		act: (fn: (b: Backend) => Promise<unknown>) => Promise<void>;
		link: () => Promise<{ teamId: string; invite: string | null }>;
	} = $props();

	const game = $derived(s.game);
	const mine = $derived(roleOf(game, meId));
	const team = $derived(teamOf(game, meId));
	const lead = $derived(team?.leadId === meId);
	const pendingTeam = $derived(mine.pending ? game.crew?.teams.find((t) => t.id === mine.pending) : undefined);
	const name = (id: string) => s.players.find((p) => p.id === id)?.nickname ?? 'Someone';
	const requests = $derived(team && lead ? pendingFor(game, team.id) : []);
	let newName = $state('');
	let note = $state('');
	let solo = $state(false);

	const send = (a: CrewAction) => act((b) => b.crew(game.id, a, meId));
	async function share() {
		note = '';
		try {
			const { teamId, invite } = await link();
			const url = `${location.origin}/join/${game.code}?team=${encodeURIComponent(teamId)}${invite ? `&invite=${encodeURIComponent(invite)}` : ''}`;
			const text = `Join team ${team?.name} in Snap Scramble`;
			if (navigator.share) await navigator.share({ title: text, url }).catch(() => {});
			else {
				await navigator.clipboard.writeText(url);
				note = 'Link copied.';
			}
		} catch {
			note = "The link didn't load. Try again.";
		}
	}
</script>

<section class="panel stack team" aria-labelledby="team-title">
	{#if team}
		<h2 id="team-title">Team {team.name}</h2>
		<p class="small">
			{#each teamMembers(game, team.id) as id, i (id)}{i ? ', ' : ''}{name(id)}{id === team.leadId ? ' (lead)' : ''}{/each}
		</p>
		{#each requests as id (id)}
			<div class="row req">
				<span><strong>{name(id)}</strong> wants to join.</span>
				<button class="btn small" onclick={() => send({ action: 'team_decide', playerId: id, approve: true })}>Let in</button>
				<button class="btn small quiet" onclick={() => send({ action: 'team_decide', playerId: id, approve: false })}>Say no</button>
			</div>
		{/each}
		<div class="row">
			<button class="btn small quiet" onclick={share}>Share team link</button>
			<button class="btn small quiet" onclick={() => send({ action: 'team_leave' })}>Leave team</button>
		</div>
		<p class="muted small">{lead ? 'Your link adds people straight to your team.' : `People who use your link wait for ${name(team.leadId)} to let them in.`}</p>
		{#if note}<p class="small" role="status">{note}</p>{/if}
	{:else if pendingTeam}
		<h2 id="team-title">Waiting on team {pendingTeam.name}</h2>
		<p class="small">{name(pendingTeam.leadId)} will let you in. You can shoot in the meantime.</p>
		<button class="btn small quiet" onclick={() => send({ action: 'team_cancel' })}>Cancel the request</button>
	{:else if !solo}
		<h2 id="team-title">Pick a team</h2>
		<form class="searchrow" onsubmit={(e) => (e.preventDefault(), newName.trim() && send({ action: 'team_create', name: newName }).then(() => (newName = '')))}>
			<label class="field"><span>Start a team</span><input type="text" maxlength="24" placeholder="Team name" bind:value={newName} /></label>
			<button class="btn small" type="submit" disabled={!newName.trim()}>Start</button>
		</form>
		{#if game.crew?.teams.length}
			<ul class="plain">
				{#each game.crew.teams as t (t.id)}
					<li class="row">
						<span><strong>{t.name}</strong> <span class="muted small">{teamMembers(game, t.id).length} · lead {name(t.leadId)}</span></span>
						<button class="btn small quiet" onclick={() => send({ action: 'team_request', teamId: t.id })}>Ask to join</button>
					</li>
				{/each}
			</ul>
		{/if}
		<button class="btn small ghost" onclick={() => (solo = true)}>Play on my own</button>
	{/if}
</section>

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		justify-content: space-between;
	}
	.req span {
		flex: 1 1 100%;
	}
	.plain {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 8px;
	}
</style>
