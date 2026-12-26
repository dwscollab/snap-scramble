<script lang="ts">
	// A small map of the one place a prompt names, with the area where photos count
	// and a link to directions. Google Maps when a browser key is set; otherwise a
	// drawn pin (no tiles, no network) for local and demo modes.
	import { onMount } from 'svelte';
	import type { Place } from '$lib/game/types';
	import { publicEnv, services } from '$lib/services/env';

	let { place, label, height = 170 }: { place: Place; /** Shown in place of the name (mystery spots). */ label?: string; height?: number } = $props();
	const shown = $derived(label ?? place.name);

	const directions = $derived(
		`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.lat},${place.lng}`)}${place.placeId && !label ? `&query_place_id=${encodeURIComponent(place.placeId)}` : ''}`
	);

	let gEl = $state<HTMLDivElement>();
	let gFailed = $state(false);
	const useGoogle = services.maps === 'google';

	onMount(() => {
		if (!useGoogle) return;
		let cancelled = false;
		let circle: google.maps.Circle | null = null;
		let marker: google.maps.marker.AdvancedMarkerElement | null = null;
		(async () => {
			try {
				const { setOptions, importLibrary } = await import('@googlemaps/js-api-loader');
				setOptions({ key: publicEnv.mapsKey, v: 'weekly' });
				const { Map, Circle } = await importLibrary('maps');
				const { AdvancedMarkerElement } = await importLibrary('marker');
				if (cancelled || !gEl) return;
				const at = { lat: place.lat, lng: place.lng };
				const map = new Map(gEl, { center: at, zoom: 14, mapId: publicEnv.mapId, disableDefaultUI: true, gestureHandling: 'cooperative', clickableIcons: false });
				const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2e55f0';
				circle = new Circle({ map, center: at, radius: place.radiusKm * 1000, strokeColor: accent, strokeOpacity: 0.6, strokeWeight: 2, fillColor: accent, fillOpacity: 0.08, clickable: false });
				const b = circle.getBounds();
				if (b) map.fitBounds(b, 8);
				marker = new AdvancedMarkerElement({ map, position: at, title: shown });
			} catch {
				gFailed = true;
			}
		})();
		return () => {
			cancelled = true;
			circle?.setMap(null);
			if (marker) marker.map = null;
		};
	});
</script>

<figure class="pmap">
	{#if useGoogle && !gFailed}
		<div class="g" style="height:{height}px" bind:this={gEl} role="img" aria-label="Map showing {shown}"></div>
	{:else}
		<svg class="drawn" style="height:{height}px" viewBox="0 0 320 {height}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Map showing {shown}">
			<defs>
				<pattern id="pgrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="currentColor" stroke-opacity="0.12" /></pattern>
			</defs>
			<rect width="320" height={height} fill="url(#pgrid)" />
			<circle cx="160" cy={height / 2} r={height * 0.36} fill="var(--accent)" fill-opacity="0.08" stroke="var(--accent)" stroke-opacity="0.6" stroke-width="2" />
			<path transform="translate(160 {height / 2})" d="M0 0 C-3-6-11-11-11-19 a11 11 0 0 1 22 0 c0 8-8 13-11 19z" fill="var(--accent)" stroke="#fff" stroke-width="2" />
			<circle cx="160" cy={height / 2 - 19} r="4" fill="#fff" />
		</svg>
	{/if}
	<figcaption>
		<span class="name">{shown}</span>
		<a class="dir" href={directions} target="_blank" rel="noopener noreferrer">Directions<span class="sr-only"> to {label ? 'the pin' : place.name} (opens Google Maps)</span></a>
	</figcaption>
</figure>

<style>
	.pmap {
		margin: 0;
		border-radius: var(--radius);
		overflow: hidden;
		background: var(--bg2);
		color: var(--ink);
	}
	.g,
	.drawn {
		display: block;
		width: 100%;
	}
	figcaption {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 10px 14px;
		font-size: 0.95rem;
	}
	.name {
		font-weight: 600;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.dir {
		flex: none;
		font-weight: 700;
		color: var(--accent);
		text-decoration: underline;
		text-underline-offset: 3px;
		min-height: 44px;
		display: inline-flex;
		align-items: center;
	}
</style>
