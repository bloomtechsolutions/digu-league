-- Digu League — Phase 2: online tables
-- The server (service role) is the only writer of game state. Players read:
--   games.public_state  — what everyone at the table may see
--   game_hands          — RLS: only your own cards
--   game_state          — full deck/stock/hands: NO client access at all

create table public.games (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('fixture', 'casual')),
  fixture_id    uuid unique references public.fixtures (id) on delete set null,
  join_code     text unique check (join_code ~ '^[A-Z0-9]{6}$'),
  host_id       uuid references public.profiles (id),
  status        text not null default 'waiting' check (status in ('waiting', 'playing', 'finished', 'abandoned')),
  rounds_total  int  not null default 3 check (rounds_total between 1 and 9),
  public_state  jsonb,
  version       int  not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  finished_at   timestamptz,
  check ((kind = 'fixture') = (fixture_id is not null) or status in ('finished', 'abandoned'))
);
create index games_status_idx on public.games (status);
create trigger games_touch before update on public.games
  for each row execute function public.touch_updated_at();

create table public.game_seats (
  game_id    uuid not null references public.games (id) on delete cascade,
  seat       smallint not null check (seat between 0 and 3),
  player_id  uuid references public.profiles (id),
  is_bot     boolean not null default false,
  bot_name   text,
  joined_at  timestamptz,
  primary key (game_id, seat),
  unique (game_id, player_id),
  check (not (is_bot and player_id is not null))
);
create index game_seats_player_idx on public.game_seats (player_id);

create table public.game_state (
  game_id  uuid primary key references public.games (id) on delete cascade,
  state    jsonb not null,
  version  int not null default 0
);

create table public.game_hands (
  game_id    uuid not null references public.games (id) on delete cascade,
  seat       smallint not null check (seat between 0 and 3),
  player_id  uuid references public.profiles (id),
  cards      jsonb not null default '[]'::jsonb,
  version    int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (game_id, seat)
);
create index game_hands_player_idx on public.game_hands (player_id);

create table public.game_messages (
  id         bigint generated always as identity primary key,
  game_id    uuid not null references public.games (id) on delete cascade,
  player_id  uuid not null references public.profiles (id),
  body       text not null check (length(trim(body)) between 1 and 200),
  created_at timestamptz not null default now()
);
create index game_messages_game_idx on public.game_messages (game_id, id);

-- ─────────────────────────────────────────────────────────────
-- Helpers
-- ─────────────────────────────────────────────────────────────
create or replace function public.is_seated(p_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.game_seats
    where game_id = p_game_id and player_id = auth.uid()
  );
$$;
grant execute on function public.is_seated(uuid) to authenticated;

-- Atomic write of one game step: full state (optimistic version check), public view,
-- every hand, and status. Called by the server with the service role only.
create or replace function public.apply_game_state(
  p_game_id          uuid,
  p_expected_version int,
  p_state            jsonb,
  p_public           jsonb,
  p_hands            jsonb,   -- array of 4 card arrays, index = seat
  p_status           text
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new int;
begin
  if p_expected_version = 0 then
    insert into public.game_state (game_id, state, version)
    values (p_game_id, p_state, 1)
    on conflict (game_id) do nothing;
    if not found then
      raise exception 'version_conflict' using errcode = '40001';
    end if;
    v_new := 1;
  else
    update public.game_state
       set state = p_state, version = version + 1
     where game_id = p_game_id and version = p_expected_version
     returning version into v_new;
    if v_new is null then
      raise exception 'version_conflict' using errcode = '40001';
    end if;
  end if;

  update public.games
     set public_state = p_public,
         status = p_status,
         version = v_new,
         finished_at = case when p_status in ('finished', 'abandoned') then coalesce(finished_at, now()) else null end
   where id = p_game_id;

  for i in 0..3 loop
    update public.game_hands
       set cards = coalesce(p_hands -> i, '[]'::jsonb), version = v_new, updated_at = now()
     where game_id = p_game_id and seat = i
       and cards is distinct from coalesce(p_hands -> i, '[]'::jsonb);
  end loop;

  return v_new;
end;
$$;
revoke all on function public.apply_game_state(uuid, int, jsonb, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.apply_game_state(uuid, int, jsonb, jsonb, jsonb, text) to service_role;

-- Online fixture result: written by the server when an online match finishes.
-- Idempotent — a completed fixture is left untouched.
create or replace function public.record_online_result(
  p_fixture_id uuid,
  p_rounds     jsonb,
  p_game_id    uuid
)
returns public.fixtures
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fixture public.fixtures;
  v_home int := 0;
  v_away int := 0;
  r jsonb;
begin
  select * into v_fixture from public.fixtures where id = p_fixture_id for update;
  if not found then
    raise exception 'Fixture not found';
  end if;
  if v_fixture.status in ('completed', 'void') then
    return v_fixture;
  end if;

  delete from public.fixture_rounds where fixture_id = p_fixture_id;
  for r in select * from jsonb_array_elements(p_rounds) loop
    insert into public.fixture_rounds (fixture_id, round_no, home_points, away_points, entered_by)
    values (p_fixture_id, (r->>'round_no')::int, (r->>'home')::int, (r->>'away')::int, null);
    v_home := v_home + (r->>'home')::int;
    v_away := v_away + (r->>'away')::int;
  end loop;

  update public.fixtures
     set status = 'completed', home_total = v_home, away_total = v_away,
         winner_pair_id = case when v_home > v_away then home_pair_id
                               when v_away > v_home then away_pair_id end,
         completed_at = now()
   where id = p_fixture_id
   returning * into v_fixture;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (null, 'result.recorded_online', 'fixture', p_fixture_id::text,
          jsonb_build_object('game_id', p_game_id, 'new', p_rounds));
  return v_fixture;
end;
$$;
revoke all on function public.record_online_result(uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.record_online_result(uuid, jsonb, uuid) to service_role;

-- Fixture status follows its online game (server only).
create or replace function public.set_fixture_live(p_fixture_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.fixtures set status = 'in_progress'
   where id = p_fixture_id and status = 'scheduled';
$$;
revoke all on function public.set_fixture_live(uuid) from public, anon, authenticated;
grant execute on function public.set_fixture_live(uuid) to service_role;

-- ─────────────────────────────────────────────────────────────
-- RLS
-- ─────────────────────────────────────────────────────────────
alter table public.games         enable row level security;
alter table public.game_seats    enable row level security;
alter table public.game_state    enable row level security;  -- no policies: server only
alter table public.game_hands    enable row level security;
alter table public.game_messages enable row level security;

create policy games_read on public.games for select to authenticated
  using (public.is_seated(id) or public.is_admin());

create policy game_seats_read on public.game_seats for select to authenticated
  using (public.is_seated(game_id) or public.is_admin());

-- Only your own cards. Admins don't get other players' hands either.
create policy game_hands_own on public.game_hands for select to authenticated
  using (player_id = auth.uid());

create policy game_messages_read on public.game_messages for select to authenticated
  using (public.is_seated(game_id) or public.is_admin());
create policy game_messages_send on public.game_messages for insert to authenticated
  with check (
    player_id = auth.uid()
    and public.is_seated(game_id)
    and exists (select 1 from public.games g where g.id = game_id and g.status in ('waiting', 'playing'))
  );

grant select on public.games, public.game_seats, public.game_hands, public.game_messages to authenticated;
grant insert on public.game_messages to authenticated;
revoke all on public.game_state from anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- Realtime (Supabase applies RLS to postgres_changes)
-- ─────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.games, public.game_seats, public.game_hands, public.game_messages;
  end if;
end;
$$;
