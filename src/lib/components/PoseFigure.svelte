<script lang="ts">
	// A stick-figure drawing of the pose a pose dare asks for.
	import { poseById } from '$lib/content/poses';

	let { id, size = 150 }: { id: string; size?: number } = $props();
	const pose = $derived(poseById(id));
	const d = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
</script>

{#if pose}
	<svg class="pose" viewBox="0 0 120 90" width={size} height={(size * 90) / 120} role="img" aria-label="Stick figures showing the pose: {pose.name}">
		{#each pose.props ?? [] as pr, i (i)}<path d={d(pr)} class="prop" />{/each}
		{#each pose.figures as f, i (i)}
			<g class={i === 0 ? 'a' : 'b'}>
				{#each f.lines as l, j (j)}<path d={d(l)} />{/each}
				<circle cx={f.head[0]} cy={f.head[1]} r="6" />
			</g>
		{/each}
	</svg>
{/if}

<style>
	.pose {
		display: block;
	}
	path,
	circle {
		fill: none;
		stroke-width: 3.2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.a path,
	.a circle {
		stroke: var(--accent);
	}
	.b path,
	.b circle {
		stroke: var(--ink);
	}
	.prop {
		stroke: var(--muted);
		stroke-width: 2;
		opacity: 0.7;
	}
</style>
