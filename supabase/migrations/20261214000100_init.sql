-- Digu League — Phase 1 schema
-- Players sign in with Supabase Auth using an admin-issued code + 6-digit PIN
-- (the code maps to a synthetic email: <code>@players.digu.local).

-- ─────────────────────────────────────────────────────────────
-- Profiles & roles
-- ─────────────────────────────────────────────────────────────
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  code          text not null unique check (code ~ '^[A-Z0-9]{3,16}$'),
  display_name  text not null check (length(trim(display_name)) between 1 and 60),
  role          text not null default 'player' check (role in ('admin', 'player')),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Trusted role check used by every policy. SECURITY DEFINER so it can read
-- profiles regardless of the caller's own policies.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and active
  );
$$;

-- ─────────────────────────────────────────────────────────────
-- Seasons
-- ─────────────────────────────────────────────────────────────
create table public.seasons (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (length(trim(name)) between 1 and 80),
  status           text not null default 'active' check (status in ('draft', 'active', 'completed')),
  rounds_per_match int  not null default 3 check (rounds_per_match between 1 and 9),
  points_win       int  not null default 2,
  points_draw      int  not null default 1,
  points_loss      int  not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Only one active season at a time.
create unique index seasons_one_active on public.seasons ((status)) where status = 'active';

-- ─────────────────────────────────────────────────────────────
-- Pairs (teams of two)
-- ─────────────────────────────────────────────────────────────
create table public.pairs (
  id          uuid primary key default gen_random_uuid(),
  season_id   uuid not null references public.seasons (id) on delete cascade,
  name        text not null check (length(trim(name)) between 1 and 40),
  created_at  timestamptz not null default now(),
  unique (season_id, name)
);
create index pairs_season_idx on public.pairs (season_id);

create table public.pair_members (
  pair_id    uuid not null references public.pairs (id) on delete cascade,
  season_id  uuid not null references public.seasons (id) on delete cascade,
  player_id  uuid not null references public.profiles (id) on delete restrict,
  seat       smallint not null check (seat in (1, 2)),
  primary key (pair_id, seat),
  unique (season_id, player_id)          -- a player belongs to one pair per season
);
create index pair_members_player_idx on public.pair_members (player_id);

-- ─────────────────────────────────────────────────────────────
-- Fixtures & round scores
-- ─────────────────────────────────────────────────────────────
create table public.fixtures (
  id              uuid primary key default gen_random_uuid(),
  season_id       uuid not null references public.seasons (id) on delete cascade,
  matchday        int  not null check (matchday >= 1),
  home_pair_id    uuid not null references public.pairs (id) on delete restrict,
  away_pair_id    uuid not null references public.pairs (id) on delete restrict,
  scheduled_at    timestamptz,
  venue           text,
  mode            text not null default 'in_person' check (mode in ('in_person', 'online')),
  status          text not null default 'scheduled'
                  check (status in ('scheduled', 'in_progress', 'completed', 'void')),
  home_total      int,
  away_total      int,
  winner_pair_id  uuid references public.pairs (id),
  completed_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (home_pair_id <> away_pair_id)
);
create index fixtures_season_idx on public.fixtures (season_id, matchday);
create index fixtures_home_idx on public.fixtures (home_pair_id);
create index fixtures_away_idx on public.fixtures (away_pair_id);

create table public.fixture_rounds (
  fixture_id   uuid not null references public.fixtures (id) on delete cascade,
  round_no     int  not null check (round_no between 1 and 9),
  home_points  int  not null,
  away_points  int  not null,
  entered_by   uuid references public.profiles (id),
  created_at   timestamptz not null default now(),
  primary key (fixture_id, round_no)
);

-- ─────────────────────────────────────────────────────────────
-- Audit log
-- ─────────────────────────────────────────────────────────────
create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid references public.profiles (id),
  action      text not null,
  entity      text not null,
  entity_id   text,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_log_entity_idx on public.audit_log (entity, entity_id);

-- ─────────────────────────────────────────────────────────────
-- updated_at trigger
-- ─────────────────────────────────────────────────────────────
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger seasons_touch before update on public.seasons
  for each row execute function public.touch_updated_at();
create trigger fixtures_touch before update on public.fixtures
  for each row execute function public.touch_updated_at();

-- ─────────────────────────────────────────────────────────────
-- Result recording (transactional, admin-only)
-- p_rounds: [{"round_no":1,"home":120,"away":-15}, ...]
-- ─────────────────────────────────────────────────────────────
create or replace function public.record_fixture_result(
  p_fixture_id uuid,
  p_rounds     jsonb,
  p_reason     text default null
)
returns public.fixtures
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fixture  public.fixtures;
  v_rounds   int;
  v_home     int := 0;
  v_away     int := 0;
  v_count    int;
  v_prev     jsonb;
  r          jsonb;
begin
  if not public.is_admin() then
    raise exception 'Only admins can record results' using errcode = '42501';
  end if;

  select * into v_fixture from public.fixtures where id = p_fixture_id for update;
  if not found then
    raise exception 'Fixture not found';
  end if;
  if v_fixture.status = 'void' then
    raise exception 'Fixture is void — restore it before recording a result';
  end if;
  if v_fixture.status = 'completed' and coalesce(trim(p_reason), '') = '' then
    raise exception 'A reason is required to change a completed result';
  end if;

  select rounds_per_match into v_rounds from public.seasons where id = v_fixture.season_id;

  v_count := jsonb_array_length(p_rounds);
  if v_count <> v_rounds then
    raise exception 'Expected % rounds, got %', v_rounds, v_count;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('round_no', round_no, 'home', home_points, 'away', away_points) order by round_no), '[]'::jsonb)
    into v_prev
    from public.fixture_rounds where fixture_id = p_fixture_id;

  delete from public.fixture_rounds where fixture_id = p_fixture_id;

  for r in select * from jsonb_array_elements(p_rounds) loop
    if (r->>'round_no')::int not between 1 and v_rounds then
      raise exception 'Invalid round number %', r->>'round_no';
    end if;
    insert into public.fixture_rounds (fixture_id, round_no, home_points, away_points, entered_by)
    values (p_fixture_id, (r->>'round_no')::int, (r->>'home')::int, (r->>'away')::int, auth.uid());
    v_home := v_home + (r->>'home')::int;
    v_away := v_away + (r->>'away')::int;
  end loop;

  update public.fixtures
     set status = 'completed',
         home_total = v_home,
         away_total = v_away,
         winner_pair_id = case
           when v_home > v_away then home_pair_id
           when v_away > v_home then away_pair_id
           else null end,
         completed_at = now()
   where id = p_fixture_id
   returning * into v_fixture;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(),
          case when v_prev = '[]'::jsonb then 'result.recorded' else 'result.changed' end,
          'fixture', p_fixture_id::text,
          jsonb_build_object('previous', v_prev, 'new', p_rounds, 'reason', p_reason));

  return v_fixture;
end;
$$;

create or replace function public.set_fixture_void(
  p_fixture_id uuid,
  p_void       boolean,
  p_reason     text
)
returns public.fixtures
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fixture public.fixtures;
begin
  if not public.is_admin() then
    raise exception 'Only admins can void fixtures' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'A reason is required';
  end if;

  select * into v_fixture from public.fixtures where id = p_fixture_id for update;
  if not found then
    raise exception 'Fixture not found';
  end if;

  if p_void then
    update public.fixtures
       set status = 'void', home_total = null, away_total = null,
           winner_pair_id = null, completed_at = null
     where id = p_fixture_id returning * into v_fixture;
    delete from public.fixture_rounds where fixture_id = p_fixture_id;
  else
    if v_fixture.status <> 'void' then
      raise exception 'Fixture is not void';
    end if;
    update public.fixtures set status = 'scheduled'
     where id = p_fixture_id returning * into v_fixture;
  end if;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), case when p_void then 'fixture.voided' else 'fixture.restored' end,
          'fixture', p_fixture_id::text, jsonb_build_object('reason', p_reason));

  return v_fixture;
end;
$$;

revoke all on function public.record_fixture_result(uuid, jsonb, text) from public, anon;
revoke all on function public.set_fixture_void(uuid, boolean, text) from public, anon;
grant execute on function public.record_fixture_result(uuid, jsonb, text) to authenticated;
grant execute on function public.set_fixture_void(uuid, boolean, text) to authenticated;
grant execute on function public.is_admin() to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Row Level Security
-- Reads: any signed-in, active player. Writes: admins only.
-- (The venue live screen reads server-side with the service key.)
-- ─────────────────────────────────────────────────────────────
alter table public.profiles       enable row level security;
alter table public.seasons        enable row level security;
alter table public.pairs          enable row level security;
alter table public.pair_members   enable row level security;
alter table public.fixtures       enable row level security;
alter table public.fixture_rounds enable row level security;
alter table public.audit_log      enable row level security;

create policy profiles_read  on public.profiles for select to authenticated using (true);
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy seasons_read  on public.seasons for select to authenticated using (true);
create policy seasons_admin_insert on public.seasons for insert to authenticated with check (public.is_admin());
create policy seasons_admin_update on public.seasons for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy pairs_read  on public.pairs for select to authenticated using (true);
create policy pairs_admin_insert on public.pairs for insert to authenticated with check (public.is_admin());
create policy pairs_admin_update on public.pairs for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy pairs_admin_delete on public.pairs for delete to authenticated using (public.is_admin());

create policy pair_members_read  on public.pair_members for select to authenticated using (true);
create policy pair_members_admin_insert on public.pair_members for insert to authenticated with check (public.is_admin());
create policy pair_members_admin_delete on public.pair_members for delete to authenticated using (public.is_admin());

create policy fixtures_read  on public.fixtures for select to authenticated using (true);
create policy fixtures_admin_insert on public.fixtures for insert to authenticated with check (public.is_admin());
-- Admins may edit schedule/venue/mode directly; results go through record_fixture_result.
create policy fixtures_admin_update on public.fixtures for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy fixtures_admin_delete on public.fixtures for delete to authenticated
  using (public.is_admin() and status = 'scheduled');

create policy fixture_rounds_read on public.fixture_rounds for select to authenticated using (true);
-- No direct writes to fixture_rounds: only via record_fixture_result.

create policy audit_log_admin_read on public.audit_log for select to authenticated using (public.is_admin());
-- No direct writes to audit_log from clients.

-- Prevent admins changing results columns directly (must go through the RPC).
create or replace function public.guard_fixture_result_columns()
returns trigger language plpgsql as $$
begin
  -- Inside the SECURITY DEFINER RPCs current_user is the function owner, so this
  -- only blocks direct updates made with a signed-in user's token.
  if current_user = 'authenticated'
     and (new.status is distinct from old.status
          or new.home_total is distinct from old.home_total
          or new.away_total is distinct from old.away_total
          or new.winner_pair_id is distinct from old.winner_pair_id) then
    -- Allow scheduled <-> in_progress only.
    if not (old.status in ('scheduled','in_progress') and new.status in ('scheduled','in_progress')
            and new.home_total is not distinct from old.home_total
            and new.away_total is not distinct from old.away_total
            and new.winner_pair_id is not distinct from old.winner_pair_id) then
      raise exception 'Use record_fixture_result / set_fixture_void to change results';
    end if;
  end if;
  return new;
end;
$$;
create trigger fixtures_guard_results before update on public.fixtures
  for each row execute function public.guard_fixture_result_columns();
