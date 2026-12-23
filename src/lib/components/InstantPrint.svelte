<script lang="ts">
	// A generic instant-film print: square photo, white frame, wide caption strip.
	let {
		src = '',
		caption = '',
		by = '',
		stamp = '',
		tilt = 0,
		width = 260,
		status = null,
		onclick
	}: {
		src?: string;
		caption?: string;
		by?: string;
		stamp?: string;
		tilt?: number;
		width?: number | string;
		status?: 'pass' | 'fail' | 'voting' | 'judging' | 'host' | null;
		onclick?: () => void;
	} = $props();

	const labels: Record<string, string> = { voting: 'Vote', judging: 'Judging', host: 'Host call', fail: 'Didn\'t count' };
	const w = $derived(typeof width === 'number' ? `${width}px` : width);
</script>

<svelte:element
	this={onclick ? 'button' : 'figure'}
	class="print"
	style="--w:{w}; --tilt:{tilt}deg"
	{onclick}
	type={onclick ? 'button' : undefined}
	role={onclick ? undefined : 'figure'}
	aria-label={onclick ? `${caption} by ${by}` : undefined}
>
	<div class="photo">
		{#if src}
			<img {src} alt={caption ? `Photo for: ${caption}` : 'Photo'} loading="lazy" />
		{:else}
			<div class="developing" aria-hidden="true"></div>
		{/if}
		{#if status && status !== 'pass'}
			<span class="tag {status}">{labels[status]}</span>
		{/if}
	</div>
	<figcaption>
		<span class="hand cap">{caption}</span>
		<span class="meta">
			{#if by}<span class="hand by">{by}</span>{/if}
			{#if stamp}<span class="stamp">{stamp}</span>{/if}
		</span>
	</figcaption>
</svelte:element>

<style>
	.print {
		display: block;
		width: var(--w);
		max-width: 100%;
		margin: 0;
		padding: 5% 5% 0;
		background: var(--paper);
		color: #2b2b2b;
		border: 0;
		border-radius: 3px;
		box-shadow:
			0 1px 1px rgba(0, 0, 0, 0.12),
			0 12px 24px rgba(0, 0, 0, 0.28);
		transform: rotate(var(--tilt));
		text-align: left;
		font: inherit;
		cursor: default;
		transition: transform 0.2s ease;
	}
	button.print {
		cursor: pointer;
	}
	button.print:active {
		transform: rotate(0deg) scale(0.98);
	}
	.photo {
		position: relative;
		aspect-ratio: 1;
		background: #222;
		overflow: hidden;
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
		animation: develop 1.4s ease-out;
	}
	.developing {
		width: 100%;
		height: 100%;
		background: linear-gradient(135deg, #3a3530, #6b625a, #3a3530);
		background-size: 300% 300%;
		animation: shimmer 2s ease-in-out infinite;
	}
	@keyframes develop {
		from {
			filter: brightness(1.9) saturate(0.2) blur(2px);
		}
		to {
			filter: none;
		}
	}
	@keyframes shimmer {
		50% {
			background-position: 100% 100%;
		}
	}
	.tag {
		position: absolute;
		top: 8px;
		left: 8px;
		font: 700 12px Rubik, sans-serif;
		padding: 4px 8px;
		border-radius: 999px;
		background: #ffd23f;
		color: #2a1d00;
	}
	.tag.fail {
		background: #444;
		color: #fff;
	}
	.tag.judging {
		background: rgba(255, 255, 255, 0.85);
	}
	figcaption {
		display: grid;
		gap: 2px;
		padding: 8px 2px 10px;
		min-height: 22%;
	}
	.cap {
		font-size: calc(var(--w) * 0.075);
		font-size: clamp(15px, 1.05em, 24px);
		line-height: 1.05;
	}
	.meta {
		display: flex;
		justify-content: space-between;
		gap: 6px;
		align-items: baseline;
	}
	.by {
		color: #8a3b2e;
		font-size: 17px;
	}
	.stamp {
		font: 600 11px Rubik, sans-serif;
		color: #7b746a;
		text-align: right;
	}
</style>
