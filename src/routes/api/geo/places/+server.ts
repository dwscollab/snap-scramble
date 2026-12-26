import { json } from '@sveltejs/kit';
import { searchPlaces } from '$lib/server/maps';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	const lat = Number(url.searchParams.get('lat'));
	const lng = Number(url.searchParams.get('lng'));
	const near = url.searchParams.has('lat') && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined;
	return json({ places: q ? await searchPlaces(q, near) : [] });
};
