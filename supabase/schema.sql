-- Snap Scramble: Supabase schema with row-level security.
-- Run once in the Supabase SQL editor (Database > SQL editor > New query).
--
-- Model: the server (SvelteKit routes, service-role key) does every write after
-- checking the rules; phones read their own games directly, protected by RLS,
-- and subscribe to the games row for live updates.

create extension if not exists pgcrypto;

-- Games ------------------------------------------------------------------------
create table if not exists public.games (
	id uuid primary key default gen_random_uuid(),
	code text not null unique check (code ~ '^[A-Z0-9]{5}$'),
	host_id uuid not null references auth.users (id) on delete cascade,
	title text not null default 'Snap Scramble',
	occasion text not null check (occasion in ('party','road_trip','night_out','weekend','solo')),
	rating text not null check (rating in ('family','teen','21plus','18plus')),
	settings jsonb not null default '{}'::jsonb,   -- packs, judging, hostPlays, characterId, destination, timer...
	prompts jsonb not null default '[]'::jsonb,    -- the game's prompt list (GamePrompt[])
	status text not null default 'lobby' check (status in ('lobby','live','favorites','ended')),
	created_at timestamptz not null default now(),
	started_at timestamptz,
	ends_at timestamptz,
	ended_at timestamptz,
	updated_at timestamptz not null default now(),
	delete_after timestamptz not null default now() + interval '1 year'
);

create table if not exists public.players (
	id uuid primary key default gen_random_uuid(),
	game_id uuid not null references public.games (id) on delete cascade,
	user_id uuid not null references auth.users (id) on delete cascade,
	nickname text not null check (char_length(nickname) between 1 and 20),
	preset text not null default 'none',
	is_host boolean not null default false,
	consent_at timestamptz,             -- adult games: the player's own 18+/21+ and sharing statement
	joined_at timestamptz not null default now(),
	unique (game_id, user_id)
);

create table if not exists public.photos (
	id uuid primary key default gen_random_uuid(),
	game_id uuid not null references public.games (id) on delete cascade,
	player_id uuid not null references public.players (id) on delete cascade,
	prompt_id text not null,
	storage_key text not null,
	original_key text not null,
	preset text not null default 'none',
	location jsonb,                     -- {lat,lng,accuracy,source,at}; never stored in the image file
	place_name text,
	place_check text check (place_check in ('in','out','unknown')),
	judge jsonb,                        -- {verdict, reason}
	challenged boolean not null default false,
	host_ruling text check (host_ruling in ('pass','fail')),
	status text not null default 'judging' check (status in ('judging','pass','fail','voting','host')),
	created_at timestamptz not null default now()
);

create table if not exists public.votes (
	photo_id uuid not null references public.photos (id) on delete cascade,
	player_id uuid not null references public.players (id) on delete cascade,
	game_id uuid not null references public.games (id) on delete cascade,
	approve boolean not null,
	created_at timestamptz not null default now(),
	primary key (photo_id, player_id)
);

create table if not exists public.favorites (
	photo_id uuid not null references public.photos (id) on delete cascade,
	player_id uuid not null references public.players (id) on delete cascade,
	game_id uuid not null references public.games (id) on delete cascade,
	primary key (photo_id, player_id)
);

create table if not exists public.host_lines (
	id uuid primary key default gen_random_uuid(),
	game_id uuid not null references public.games (id) on delete cascade,
	event text not null,
	text text not null,
	created_at timestamptz not null default now()
);

-- The growing shared prompt library (AI and checked host prompts land here).
create table if not exists public.prompt_library (
	id text primary key,
	text text not null,
	rating text not null check (rating in ('family','teen','21plus','18plus')),
	data jsonb not null,                -- the full Prompt record
	stats jsonb not null default '{"used":0,"swapped":0,"denied":0,"skipped":0,"completed":0}'::jsonb,
	created_at timestamptz not null default now()
);

-- Per-game photo keys live in a schema the API never exposes. Deleting a game
-- deletes its key, which makes its photos unreadable.
create schema if not exists private;
create table if not exists private.game_keys (
	game_id uuid primary key references public.games (id) on delete cascade,
	key_b64 text not null,
	created_at timestamptz not null default now()
);
revoke all on schema private from anon, authenticated;

create index if not exists players_user_idx on public.players (user_id);
create index if not exists photos_game_idx on public.photos (game_id);
create index if not exists votes_game_idx on public.votes (game_id);
create index if not exists favorites_game_idx on public.favorites (game_id);
create index if not exists lines_game_idx on public.host_lines (game_id, created_at);
create index if not exists games_delete_idx on public.games (delete_after);

-- Membership check used by every policy (security definer avoids RLS recursion).
create or replace function public.is_member(g uuid)
returns boolean language sql stable security definer set search_path = public as $$
	select exists (select 1 from public.players where game_id = g and user_id = auth.uid())
	    or exists (select 1 from public.games where id = g and host_id = auth.uid());
$$;
revoke all on function public.is_member(uuid) from public;
grant execute on function public.is_member(uuid) to authenticated;

-- Row-level security: members read their own games; nobody writes from the phone.
alter table public.games enable row level security;
alter table public.players enable row level security;
alter table public.photos enable row level security;
alter table public.votes enable row level security;
alter table public.favorites enable row level security;
alter table public.host_lines enable row level security;
alter table public.prompt_library enable row level security;

drop policy if exists games_read on public.games;
create policy games_read on public.games for select to authenticated using (public.is_member(id));
drop policy if exists players_read on public.players;
create policy players_read on public.players for select to authenticated using (public.is_member(game_id));
drop policy if exists photos_read on public.photos;
create policy photos_read on public.photos for select to authenticated using (public.is_member(game_id));
drop policy if exists votes_read on public.votes;
create policy votes_read on public.votes for select to authenticated using (public.is_member(game_id));
drop policy if exists favorites_read on public.favorites;
create policy favorites_read on public.favorites for select to authenticated using (public.is_member(game_id));
drop policy if exists lines_read on public.host_lines;
create policy lines_read on public.host_lines for select to authenticated using (public.is_member(game_id));
-- prompt_library: no policies, so only the server (service role) can read or write it.

-- Live updates: phones subscribe to their game's row; the server bumps updated_at on every change.
do $$ begin
	alter publication supabase_realtime add table public.games;
exception when duplicate_object then null; end $$;

-- Keep-alive target for the daily cron (cheap, no data).
create or replace function public.keepalive() returns int language sql stable as $$ select 1 $$;
