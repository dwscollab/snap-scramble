<script lang="ts">
	// For the host: who's playing, when they last posted, judges, and removing someone.
	import { isBooted, isJudge, teamOf } from '$lib/game/rules';
	import type { GameSnapshot } from '$lib/game/types';
	import type { Backend } from '$lib/services/backend';

	let { s, now, act }: { s: GameSnapshot; now: number; act: (fn: (b: Backend) => Promise<unknown>) => Promise<void> } = $props();
	const game = $derived(s.game);
	const others = $derived(s.players.filter((p) => !p.isHost));
	const judges = $derived(others.filter((p) => isJudge(game, p.id)).length);
	function lastPost(id: string): string {
		const t = Math.max(0, ...s.photos.filter((p) => p.playerId === id).map((p) => p.createdAt));
		if (!t) return 'no photos yet';
		const min = Math.round((now - t) / 60_000);
		return min < 1 ? 'posted just now' : min < 60 ? `last photo ${min} min ago` : `last photo ${Math.floor(min / 60)} hr ${min % 60} min ago`;
	}
	function remove(id: string, nickname: string) {
		if (!confirm(`Remove ${nickname} from the game? They can't come back in.`)) return;
		void act((b) => b.crew(game.id, { action: 'boot', playerId: id }, null));
	}
</script>

<details class="panel hostplayers">
	<summary>Players and judges ({others.filter((p) => !isBooted(game, p.id)).length})</summary>
	<p class="muted small">
		{judges ? 'Judges decide the photos the AI isn\'t sure about. Nobody judges their own team.' : 'Make someone a judge and they decide the photos the AI isn\'t sure about.'}
	</p>
	<ul>
		{#each others as p (p.id)}
			{const out = $derived(isBooted(game, p.id))}
			{const t = $derived(teamOf(game, p.id))}
			<li class={{ out }}>
				<span class="who"><strong>{p.nickname}</strong>{#if t}<span class="muted small"> · {t.name}</span>{/if}<br /><span class="muted small">{out ? 'removed' : lastPost(p.id)}</span></span>
				{#if !out}
					<button class="btn small quiet" aria-pressed={isJudge(game, p.id)} onclick={() => act((b) => b.crew(game.id, { action: 'judge', playerId: p.id, on: !isJudge(game, p.id) }, null))}>{isJudge(game, p.id) ? 'Judge' : 'Make judge'}</button>
					<button class="btn small quiet" onclick={() => remove(p.id, p.nickname)}>Remove</button>
				{/if}
			</li>
		{:else}
			<li class="muted small">Nobody has joined yet.</li>
		{/each}
	</ul>
</details>

<style>
	summary {
		font-weight: 700;
		cursor: pointer;
		min-height: 44px;
		display: flex;
		align-items: center;
	}
	ul {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
		display: grid;
		gap: 10px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.who {
		flex: 1;
	}
	li.out {
		opacity: 0.6;
	}
	button[aria-pressed='true'] {
		background: var(--accent);
		color: var(--on-accent, #fff);
	}
</style>
