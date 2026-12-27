import { json } from '@sveltejs/kit';
import { searchPlaces } from '$lib/server/maps';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	const lat = Number(url.searchParams.get('lat'));
	const lng = Number(url.searchParams.get('lng'));
	const near = url.searchParams.has('lat') && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined;
	const box = (url.searchParams.get('box') ?? '').split(',').map(Number);
	const bias = box.length === 4 && box.every(Number.isFinite) ? { south: box[0], west: box[1], north: box[2], east: box[3] } : undefined;
	return json({ places: q ? await searchPlaces(q, near, bias) : [] });
};
