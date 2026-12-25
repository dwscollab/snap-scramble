<script lang="ts">
	// A generic instant-film print: square photo, white frame, wide caption strip.
	// Captions use the regular typeface; the handwriting face is only a short
	// accent (the player's name) at a readable size.
	import type { Snippet } from 'svelte';

	let {
		src = '',
		caption = '',
		by = '',
		stamp = '',
		tilt = 0,
		width = 260,
		status = null,
		decorative = false,
		pressed,
		art,
		onclick
	}: {
		src?: string;
		caption?: string;
		by?: string;
		stamp?: string;
		tilt?: number;
		width?: number | string;
		status?: 'pass' | 'fail' | 'voting' | 'judging' | 'host' | null;
		/** Purely visual (hidden from screen readers). */
		decorative?: boolean;
		/** Favorite toggles: shown as a pressed button. */
		pressed?: boolean;
		/** Drawn picture instead of a photo (decorative prints). */
		art?: Snippet;
		onclick?: () => void;
	} = $props();

	const labels: Record<string, string> = { voting: 'Vote', judging: 'Judging', host: 'Host call', fail: 'Didn\'t count' };
	const w = $derived(typeof width === 'number' ? `${width}px` : width);
	const alt = $derived([caption && `Photo for "${caption}"`, by && `by ${by}`, stamp].filter(Boolean).join(', ') || 'Photo');
</script>

<svelte:element
	this={onclick ? 'button' : 'figure'}
	class="print"
	style="--w:{w}; --tilt:{tilt}deg"
	{onclick}
	type={onclick ? 'button' : undefined}
	aria-hidden={decorative ? 'true' : undefined}
	aria-pressed={onclick && pressed !== undefined ? pressed : undefined}
>
	<div class="photo">
		{#if art}
			{@render art()}
		{:else if src}
			<img {src} alt={onclick ? '' : alt} loading="lazy" />
			{#if onclick}<span class="sr-only">Photo:</span>{/if}
		{:else}
			<div class="developing" role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : 'Photo developing'}><span>Developing…</span></div>
		{/if}
		{#if status && status !== 'pass'}
			<span class="tag {status}">{labels[status]}</span>
		{/if}
	</div>
	{#if caption || by || stamp}
		<figcaption>
			{#if caption}<span class="cap">{caption}</span>{/if}
			{#if by || stamp}
				<span class="meta">
					{#if by}<span class="hand by">{by}</span>{/if}
					{#if stamp}<span class="stamp">{stamp}</span>{/if}
				</span>
			{/if}
		</figcaption>
	{/if}
</svelte:element>

<style>
	.print {
		display: block;
		width: var(--w);
		max-width: 100%;
		margin: 0;
		padding: 5% 5% 0;
		background: var(--paper);
		color: var(--paper-ink);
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
		min-height: 44px;
	}
	button.print:active {
		transform: rotate(0deg) scale(0.98);
	}
	.photo {
		position: relative;
		aspect-ratio: 1;
		background: #3b3632;
		overflow: hidden;
	}
	.photo :global(svg),
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	img {
		animation: develop 1.4s ease-out;
	}
	.developing {
		width: 100%;
		height: 100%;
		display: grid;
		place-items: center;
		color: #f3efe8;
		font-size: 0.875rem;
		font-weight: 600;
		background: linear-gradient(135deg, #3a3530, #5d554e, #3a3530);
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
		font-weight: 700;
		font-size: 0.8125rem;
		padding: 4px 8px;
		border-radius: 999px;
		background: #ffd23f;
		color: #2a1d00;
	}
	.tag.fail {
		background: #2b2b2b;
		color: #fff;
	}
	.tag.judging {
		background: #fff;
		color: #2b2b2b;
	}
	figcaption {
		display: grid;
		gap: 2px;
		padding: 8px 2px 10px;
	}
	.cap {
		font-weight: 600;
		font-size: 0.9375rem;
		line-height: 1.2;
		overflow-wrap: anywhere;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 2px 8px;
		align-items: baseline;
	}
	.by {
		color: #7a2e22;
		font-size: 1.25rem;
		line-height: 1.1;
	}
	.stamp {
		font-weight: 500;
		font-size: 0.8125rem;
		color: var(--paper-muted);
	}
	@media (prefers-reduced-motion: reduce) {
		.print {
			transform: none;
		}
	}
</style>
