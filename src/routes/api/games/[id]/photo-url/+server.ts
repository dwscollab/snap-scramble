import { error, json } from '@sveltejs/kit';
import { requireMember } from '$lib/server/games';
import { safeKey, viewUrl } from '$lib/server/storage';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, url, locals }) => {
	const { snapshot } = await requireMember(locals, params.id);
	const key = url.searchParams.get('key') ?? '';
	if (!safeKey(key) || !snapshot.photos.some((p) => p.key === key || p.originalKey === key)) error(404, 'Photo not found');
	return json({ url: await viewUrl(params.id, key) });
};
