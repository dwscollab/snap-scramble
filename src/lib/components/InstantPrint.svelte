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
		sensitive = false,
		checking = false,
		onclick,
		shareable = false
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
		/** Blurred until tapped (a photo the AI flagged for nudity). */
		sensitive?: boolean;
		/** Still waiting for the judge: covered with no tap to show yet. */
		checking?: boolean;
		onclick?: () => void;
		/** Show a Share button (phone share sheet). Hidden while the photo is blurred. */
		shareable?: boolean;
	} = $props();
	let shareNote = $state('');
	let sharing = $state(false);
	async function share() {
		sharing = true;
		const { sharePhotos } = await import('$lib/photo/share');
		const out = await sharePhotos([{ url: src, caption }]);
		sharing = false;
		shareNote = out === 'downloaded' ? 'Saved to your downloads.' : out === 'failed' ? "This photo couldn't be shared. Try again." : '';
	}
	// remembers which photo was shown, so a reused print covers the next photo again
	let revealedSrc = $state<string | null>(null);
	const veiled = $derived(sensitive && (checking || revealedSrc !== src));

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
			{#if veiled}
				<!-- covered: the real photo isn't on the page at all, so nothing can show through or flash -->
				<div class="cover-panel">
					{#if checking}
						<span class="reveal"><span class="chip" role={onclick ? undefined : 'status'}>Checking photo…</span></span>
					{:else if !onclick}
						<button type="button" class="reveal" onclick={() => (revealedSrc = src ?? null)}><span class="chip">Sensitive photo. Tap to show</span></button>
					{:else}
						<span class="reveal" aria-hidden="true"><span class="chip">Sensitive photo</span></span>
					{/if}
				</div>
			{:else}
				<img {src} alt={onclick ? '' : alt} loading="lazy" />
			{/if}
			{#if onclick}<span class="sr-only">Photo:</span>{/if}
			{#if !veiled && sensitive && !onclick}
				<button type="button" class="cover" onclick={() => (revealedSrc = null)}>Cover</button>
			{/if}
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
	{#if shareable && !onclick && src && !art && !veiled}
		<div class="sharebar">
			<button type="button" class="sharebtn" onclick={share} disabled={sharing} aria-label="Share this photo{caption ? `: ${caption}` : ''}">
				<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
				{sharing ? 'Getting it ready…' : 'Share'}
			</button>
			{#if shareNote}<span class="sharenote" role="status">{shareNote}</span>{/if}
		</div>
	{/if}
</svelte:element>

<style>
	.cover-panel {
		position: absolute;
		inset: 0;
		background:
			radial-gradient(circle at 30% 25%, rgba(255, 255, 255, 0.06), transparent 55%),
			linear-gradient(135deg, #1c1720, #2b2430 55%, #19151c);
	}
	.cover {
		position: absolute;
		top: 8px;
		right: 8px;
		padding: 6px 12px;
		min-height: 32px;
		border: 0;
		border-radius: 999px;
		font: 700 0.8125rem var(--body-font);
		color: #fff;
		background: rgba(0, 0, 0, 0.6);
		cursor: pointer;
	}
	.reveal {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 12px;
		text-align: center;
		font: 700 0.9375rem var(--body-font);
		color: #fff;
		background: transparent;
		border: 0;
		width: 100%;
		cursor: pointer;
	}
	.chip {
		display: inline-block;
		padding: 10px 14px;
		border-radius: 12px;
		background: rgba(0, 0, 0, 0.5);
		line-height: 1.3;
	}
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
		font-size: 0.9375rem;
		line-height: 1.2;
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
	.sharebar {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 0 4%;
		color: #2b2b2b;
	}
	.sharebtn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 44px;
		padding: 0 14px;
		border-radius: 999px;
		border: 1px solid rgba(0, 0, 0, 0.25);
		background: #fff;
		color: #1a1a1a;
		font: 600 0.9375rem var(--body-font);
		cursor: pointer;
	}
	.sharenote {
		font-size: 0.85rem;
	}
</style>
