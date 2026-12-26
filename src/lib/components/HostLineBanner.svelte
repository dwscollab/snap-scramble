<script lang="ts">
	import { getCharacter } from '$lib/content/characters';
	import type { HostLine } from '$lib/game/types';

	let { lines, characterId }: { lines: HostLine[]; characterId: string } = $props();
	const last = $derived(lines.at(-1));
	const c = $derived(getCharacter(characterId));
	const initials = $derived(c.name.split(' ').map((w) => w[0]).join('').slice(0, 2));
</script>

{#if last}
	<div class="host" aria-live="polite">
		<span class="avatar" aria-hidden="true">{initials}</span>
		<p><strong>{c.name}</strong> {last.text.split('\n')[0]}</p>
	</div>
{/if}

<style>
	.host {
		display: flex;
		gap: 12px;
		align-items: flex-start;
		background: var(--bg2);
		border-radius: var(--radius);
		padding: 12px 16px;
	}
	.avatar {
		flex: none;
		width: 38px;
		height: 38px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		background: var(--accent);
		color: var(--accent-ink);
		font-weight: 800;
	}
	p {
		margin: 0;
		font-size: 1rem;
	}
	strong {
		display: block;
		font-size: 0.8125rem;
		color: var(--muted);
	}
</style>
