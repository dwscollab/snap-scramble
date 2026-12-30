// Teams, team leads, judges and removed players. One pure function applies every
// change, so the server and the demo agree on the rules.
import { cleanTeamName, emptyCrew } from './rules';
import type { Crew, Game, Player } from './types';

export type CrewAction =
	| { action: 'team_create'; name: string }
	| { action: 'team_request'; teamId: string; invite?: string }
	| { action: 'team_decide'; playerId: string; approve: boolean }
	| { action: 'team_leave' }
	| { action: 'team_cancel' }
	| { action: 'judge'; playerId: string; on: boolean }
	| { action: 'boot'; playerId: string };

export const crewActions = ['team_create', 'team_request', 'team_decide', 'team_leave', 'team_cancel', 'judge', 'boot'] as const;

export class CrewError extends Error {
	constructor(
		message: string,
		public status = 400
	) {
		super(message);
	}
}

/** When a lead leaves, the longest-standing member takes over; an empty team goes away. */
function leaveTeam(crew: Crew, playerId: string) {
	const me = crew.members[playerId];
	if (!me?.team) return;
	const team = crew.teams.find((t) => t.id === me.team);
	delete me.team;
	if (!team) return;
	const rest = Object.entries(crew.members).filter(([id, r]) => r.team === team.id && !r.bootedAt && id !== playerId);
	if (!rest.length) {
		crew.teams = crew.teams.filter((t) => t.id !== team.id);
		for (const r of Object.values(crew.members)) if (r.pending === team.id) delete r.pending; // nobody left to approve them
	} else if (team.leadId === playerId) team.leadId = rest[0][0];
}

/**
 * Apply one change. `caller` is the player asking (null for a host who isn't playing),
 * `inviteOk` says whether an invite matches the team lead's own link (checked by the caller,
 * since only the server can check its signature). Returns the new crew or throws a CrewError.
 */
export function applyCrew(
	game: Pick<Game, 'crew' | 'allowTeams' | 'status'>,
	players: Pick<Player, 'id' | 'isHost' | 'joinedAt'>[],
	caller: { playerId: string | null; isHost: boolean },
	a: CrewAction,
	opts: { now?: number; newId?: () => string; inviteOk?: boolean } = {}
): Crew {
	const crew: Crew = structuredClone(game.crew ?? emptyCrew());
	const now = opts.now ?? Date.now();
	const role = (id: string) => (crew.members[id] ??= {});
	const exists = (id: string) => players.some((p) => p.id === id);
	if (game.status === 'ended') throw new CrewError('The game is over');

	if (a.action === 'judge' || a.action === 'boot') {
		if (!caller.isHost) throw new CrewError('Only the host can do that', 403);
		const target = players.find((p) => p.id === a.playerId);
		if (!target) throw new CrewError('No such player', 404);
		if (target.isHost) throw new CrewError("The host can't be changed here");
		const r = role(target.id);
		if (r.bootedAt) throw new CrewError('That player was removed');
		if (a.action === 'judge') {
			if (a.on) r.judge = true;
			else delete r.judge;
		} else {
			leaveTeam(crew, target.id);
			delete r.pending;
			delete r.judge;
			r.bootedAt = now;
		}
		return crew;
	}

	// team actions: by a player in a game with teams on
	if (!game.allowTeams) throw new CrewError("This game doesn't have teams");
	const me = caller.playerId;
	if (!me || !exists(me)) throw new CrewError('Join the game first', 403);
	const mine = role(me);
	if (mine.bootedAt) throw new CrewError('You were removed from this game', 403);

	switch (a.action) {
		case 'team_create': {
			const name = cleanTeamName(a.name);
			if (!name) throw new CrewError('Give your team a name');
			if (crew.teams.some((t) => t.name.toLowerCase() === name.toLowerCase())) throw new CrewError('A team already has that name');
			leaveTeam(crew, me);
			delete mine.pending;
			const id = opts.newId?.() ?? `t${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
			crew.teams.push({ id, name, leadId: me, createdAt: now });
			mine.team = id;
			return crew;
		}
		case 'team_request': {
			const team = crew.teams.find((t) => t.id === a.teamId);
			if (!team) throw new CrewError('That team is gone', 404);
			if (mine.team === team.id) return crew;
			if (opts.inviteOk) {
				// the team lead's own link: straight onto the team
				leaveTeam(crew, me);
				delete mine.pending;
				mine.team = team.id;
			} else {
				mine.pending = team.id; // the team lead approves or denies
			}
			return crew;
		}
		case 'team_cancel':
			delete mine.pending;
			return crew;
		case 'team_leave':
			leaveTeam(crew, me);
			return crew;
		case 'team_decide': {
			const team = crew.teams.find((t) => t.leadId === me && t.id === mine.team);
			if (!team) throw new CrewError('Only the team lead can answer requests', 403);
			const r = crew.members[a.playerId];
			if (!r || r.pending !== team.id) throw new CrewError('That request was already answered');
			delete r.pending;
			if (a.approve) {
				leaveTeam(crew, a.playerId);
				r.team = team.id;
			}
			return crew;
		}
	}
	throw new CrewError('Unknown action');
}
