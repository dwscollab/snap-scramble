import { error, json } from '@sveltejs/kit';
import { reverseGeocode } from '$lib/server/maps';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, setHeaders }) => {
	const lat = Number(url.searchParams.get('lat'));
	const lng = Number(url.searchParams.get('lng'));
	if (!Number.isFinite(lat) || !Number.isFinite(lng)) error(400, 'Bad coordinates');
	// Round to ~100 m so the cache helps and no exact point is logged.
	setHeaders({ 'cache-control': 'private, max-age=3600' });
	return json({ name: await reverseGeocode(Math.round(lat * 1000) / 1000, Math.round(lng * 1000) / 1000) });
};
