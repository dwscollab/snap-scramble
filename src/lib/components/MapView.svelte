<script lang="ts">
	// Every photo as a pin where it was taken. Google Maps when a browser key is
	// set; otherwise a drawn map (no tiles, no network) for local and demo modes.
	import { onMount } from 'svelte';
	import type { Photo, Place, TripRoute } from '$lib/game/types';
	import { publicEnv, services } from '$lib/services/env';
	import InstantPrint from './InstantPrint.svelte';

	let {
		photos,
		destination = null,
		route = null,
		targets = [],
		sensitiveFor = () => false,
		urlFor,
		captionFor,
		byFor,
		height = 380
	}: {
		photos: Photo[];
		destination?: Place | null;
		/** Road trips: the planned drive, drawn under the pins, with its towns and landmarks. */
		route?: TripRoute | null;
		/** Solo explorer: places to find, drawn as rings (filled once found). */
		targets?: { name: string; lat: number; lng: number; found: boolean }[];
		/** Photos shown blurred until tapped. */
		sensitiveFor?: (p: Photo) => boolean;
		urlFor: (p: Photo) => string;
		captionFor: (p: Photo) => string;
		byFor: (p: Photo) => string;
		height?: number;
	} = $props();

	const pinned = $derived(photos.filter((p) => p.location && p.status !== 'fail').sort((a, b) => a.createdAt - b.createdAt));
	const unknown = $derived(photos.filter((p) => !p.location).length);
	let selected = $state<Photo | null>(null);

	// ---- drawn map ----
	let box = $state<HTMLDivElement>();
	let width = $state(360);
	const road = $derived(route?.path.map(([lat, lng]) => ({ lat, lng })) ?? []);
	const pts = $derived([...pinned.map((p) => ({ lat: p.location!.lat, lng: p.location!.lng })), ...(destination ? [destination] : []), ...road, ...targets]);
	const bounds = $derived.by(() => {
		if (!pts.length) return null;
		let minLat = Math.min(...pts.map((p) => p.lat));
		let maxLat = Math.max(...pts.map((p) => p.lat));
		let minLng = Math.min(...pts.map((p) => p.lng));
		let maxLng = Math.max(...pts.map((p) => p.lng));
		const padLat = Math.max(0.01, (maxLat - minLat) * 0.15);
		const padLng = Math.max(0.01, (maxLng - minLng) * 0.15);
		minLat -= padLat;
		maxLat += padLat;
		minLng -= padLng;
		maxLng += padLng;
		return { minLat, maxLat, minLng, maxLng };
	});
	function xy(lat: number, lng: number) {
		const b = bounds!;
		const midLat = ((b.minLat + b.maxLat) / 2) * (Math.PI / 180);
		const spanX = (b.maxLng - b.minLng) * Math.cos(midLat);
		const spanY = b.maxLat - b.minLat;
		const scale = Math.min((width - 40) / spanX, (height - 40) / spanY);
		const cx = width / 2 + (lng - (b.minLng + b.maxLng) / 2) * Math.cos(midLat) * scale;
		const cy = height / 2 - (lat - (b.minLat + b.maxLat) / 2) * scale;
		return { x: cx, y: cy };
	}
	const roadPath = $derived(bounds && road.length > 1 ? road.map((p, i) => `${i ? 'L' : 'M'}${xy(p.lat, p.lng).x.toFixed(1)},${xy(p.lat, p.lng).y.toFixed(1)}`).join(' ') : '');
	const path = $derived(bounds && pinned.length > 1 ? pinned.map((p, i) => `${i ? 'L' : 'M'}${xy(p.location!.lat, p.location!.lng).x.toFixed(1)},${xy(p.location!.lat, p.location!.lng).y.toFixed(1)}`).join(' ') : '');

	$effect(() => {
		if (!box) return;
		const ro = new ResizeObserver(() => (width = box!.clientWidth || 360));
		ro.observe(box);
		return () => ro.disconnect();
	});

	// ---- Google Maps ----
	let gEl = $state<HTMLDivElement>();
	let gMap: google.maps.Map | null = null;
	let gMarkers: google.maps.marker.AdvancedMarkerElement[] = [];
	let gRoad: google.maps.Polyline | null = null;
	let gFailed = $state(false);
	let gReady = $state(false);
	const useGoogle = services.maps === 'google';

	onMount(() => {
		if (!useGoogle) return;
		let cancelled = false;
		(async () => {
			try {
				const { setOptions, importLibrary } = await import('@googlemaps/js-api-loader');
				setOptions({ key: publicEnv.mapsKey, v: 'weekly' });
				const { Map } = await importLibrary('maps');
				await importLibrary('marker');
				if (cancelled || !gEl) return;
				gMap = new Map(gEl, {
					center: destination ?? { lat: 39.5, lng: -98.35 },
					zoom: destination ? 11 : 4,
					mapId: publicEnv.mapId,
					disableDefaultUI: true,
					zoomControl: true,
					gestureHandling: 'greedy'
				});
				gReady = true;
			} catch {
				gFailed = true;
			}
		})();
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		if (!gReady || !gMap) return;
		const list = pinned;
		for (const m of gMarkers) m.map = null;
		gMarkers = [];
		const b = new google.maps.LatLngBounds();
		for (const p of list) {
			const el = document.createElement('div');
			el.className = 'gpin';
			const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2e55f0';
			el.style.cssText = `width:22px;height:22px;border-radius:50%;background:${accent};border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4)`;
			const m = new google.maps.marker.AdvancedMarkerElement({ map: gMap, position: p.location!, content: el, title: captionFor(p), gmpClickable: true });
			m.addListener('gmp-click', () => (selected = p));
			gMarkers.push(m);
			b.extend(p.location!);
		}
		if (destination) b.extend(destination);
		for (const t of targets) {
			const el = document.createElement('div');
			const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2e55f0';
			el.style.cssText = `width:16px;height:16px;border-radius:50%;border:3px solid ${accent};background:${t.found ? accent : '#fff'};box-shadow:0 1px 4px rgba(0,0,0,.35)`;
			gMarkers.push(new google.maps.marker.AdvancedMarkerElement({ map: gMap, position: t, content: el, title: `${t.name}${t.found ? ' (found)' : ''}` }));
			b.extend(t);
		}
		gRoad?.setMap(null);
		gRoad = null;
		if (road.length > 1) {
			gRoad = new google.maps.Polyline({ map: gMap, path: road, strokeColor: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2e55f0', strokeOpacity: 0.75, strokeWeight: 5, clickable: false });
			for (const p of road) b.extend(p);
		}
		if (!b.isEmpty()) gMap.fitBounds(b, 48);
	});
</script>

<div class="map" style="--h:{height}px">
	{#if useGoogle && !gFailed}
		<div class="g" bind:this={gEl} role="region" aria-label="Map of photos"></div>
	{:else}
		<div class="drawn" bind:this={box} role="region" aria-label="Map of photos">
			{#if bounds}
				<svg width={width} height={height} viewBox="0 0 {width} {height}" aria-label="Drawn map with {pinned.length} photo pins{road.length > 1 ? ' along the planned drive' : ''}{targets.length ? ` and ${targets.length} places to find` : ''}">
					<defs>
						<pattern id="grid" width="28" height="28" patternUnits="userSpaceOnUse">
							<path d="M28 0H0V28" fill="none" stroke="currentColor" stroke-opacity="0.12" />
						</pattern>
					</defs>
					<rect width={width} height={height} fill="url(#grid)" />
					{#if roadPath}
						<path d={roadPath} fill="none" stroke="currentColor" stroke-opacity="0.35" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
						{#each route?.spots ?? [] as sp (sp.name)}
							{const c = $derived(xy(sp.lat, sp.lng))}
							<circle cx={c.x} cy={c.y} r="5" fill="none" stroke="currentColor" stroke-opacity="0.7" stroke-width="2" />
						{/each}
					{/if}
					{#if path}<path d={path} fill="none" stroke="var(--accent)" stroke-width="3" stroke-dasharray="7 7" stroke-linecap="round" />{/if}
					{#if destination}
						{const d = $derived(xy(destination.lat, destination.lng))}
						<g transform="translate({d.x},{d.y})">
							<circle r="16" fill="none" stroke="currentColor" stroke-opacity="0.6" stroke-width="2" stroke-dasharray="3 4" />
							<path d="M-6 6 L0 -9 L6 6 Z" fill="currentColor" />
							<text y="30" text-anchor="middle" font-size="12" fill="currentColor">{destination.name.slice(0, 32)}</text>
						</g>
					{/if}
					{#each targets as t (t.name)}
						{const c = $derived(xy(t.lat, t.lng))}
						<circle cx={c.x} cy={c.y} r="8" fill={t.found ? 'var(--accent)' : 'var(--card)'} stroke="var(--accent)" stroke-width="3"><title>{t.name}{t.found ? ' (found)' : ''}</title></circle>
					{/each}
					{#each pinned as p, i (p.id)}
						{const c = $derived(xy(p.location!.lat, p.location!.lng))}
						<g class="pin" transform="translate({c.x},{c.y})" role="button" tabindex="0" aria-label="{i + 1}: {captionFor(p)} by {byFor(p)}" onclick={() => (selected = p)} onkeydown={(e) => e.key === 'Enter' && (selected = p)}>
							<circle r="22" fill="transparent" /><circle r="14" fill="var(--accent)" stroke="#fff" stroke-width="3" />
							<text y="5" text-anchor="middle" font-size="13" font-weight="700" fill="var(--accent-ink)">{i + 1}</text>
						</g>
					{/each}
				</svg>
			{:else}
				<p class="empty">Pins show up here as photos come in.</p>
			{/if}
		</div>
	{/if}
	{#if unknown}
		<p class="note small">{unknown} {unknown === 1 ? 'photo has' : 'photos have'} no location, so {unknown === 1 ? 'it isn\'t' : 'they aren\'t'} pinned.</p>
	{/if}
	{#if selected}
		<div class="pop" role="dialog" aria-label="Photo">
			<InstantPrint src={urlFor(selected)} caption={captionFor(selected)} by={byFor(selected)} stamp={selected.placeName ?? ''} width={220} tilt={-2} sensitive={sensitiveFor(selected)} />
			<button class="btn small close" onclick={() => (selected = null)} {@attach (el) => el.focus()}>Close</button>
		</div>
	{/if}
</div>

<style>
	.map {
		position: relative;
		border-radius: var(--radius);
		overflow: hidden;
		background: var(--bg2);
		color: var(--ink);
	}
	.g,
	.drawn {
		height: var(--h);
		width: 100%;
	}
	svg {
		display: block;
	}
	.pin {
		cursor: pointer;
	}
	.empty {
		display: grid;
		place-items: center;
		height: 100%;
		margin: 0;
		color: var(--muted);
		padding: 20px;
		text-align: center;
	}
	.note {
		margin: 0;
		padding: 8px 12px;
		color: var(--muted);
	}
	.pop {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		gap: 10px;
		align-content: center;
		background: rgba(0, 0, 0, 0.55);
	}
	.close {
		color: #fff;
	}
</style>
