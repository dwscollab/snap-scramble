import { error, json } from '@sveltejs/kit';
import { teamOf } from '$lib/game/rules';
import { makeTeamInvite } from '$lib/server/claim';
import { requireMember } from '$lib/server/games';
import type { RequestHandler } from './$types';

// The team lead's own share link, which joins someone straight onto the team.
// Anyone else on the team gets a link that asks the lead first (no invite in it).
export const GET: RequestHandler = async ({ params, locals }) => {
	const { snapshot: s, player } = await requireMember(locals, params.id);
	const team = player ? teamOf(s.game, player.id) : null;
	if (!team) error(404, "You're not on a team");
	return json({ teamId: team.id, invite: team.leadId === player!.id ? makeTeamInvite(s.game.id, team.id, team.leadId) : null });
};
