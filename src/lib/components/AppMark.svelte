<script lang="ts">
	// Snap Scramble's mark: an outline instant camera with a print sliding out.
	// Drawn in the current text color; the print's picture shows the page color.
	let { size = 44, color = 'var(--accent)', ground = 'var(--bg)' }: { size?: number; color?: string; ground?: string } = $props();
</script>

<svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" style="color: {color}">
	<g fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
		<path d="M23 13v-3a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3" />
		<rect x="7" y="13" width="50" height="32" rx="8" />
		<circle cx="32" cy="29" r="8" />
		<path d="M14 20h6" />
	</g>
	<rect x="19" y="44" width="26" height="15" rx="2.5" fill="currentColor" />
	<rect x="23" y="47" width="18" height="8" rx="1" style="fill: {ground}" />
</svg>
