import { json } from '@sveltejs/kit';
import { searchPlaces } from '$lib/server/maps';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	return json({ places: q ? await searchPlaces(q) : [] });
};
