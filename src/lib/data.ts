import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { computeStandings, type StandingRow } from "@/lib/league/standings";

export type FixtureStatus = "scheduled" | "in_progress" | "completed" | "void";

export interface Season {
  id: string;
  name: string;
  status: "draft" | "active" | "completed";
  rounds_per_match: number;
  points_win: number;
  points_draw: number;
  points_loss: number;
}

export interface PairView {
  id: string;
  name: string;
  members: { id: string; name: string; code: string; seat: number }[];
}

export interface FixtureView {
  id: string;
  matchday: number;
  homePairId: string;
  awayPairId: string;
  homeName: string;
  awayName: string;
  scheduledAt: string | null;
  venue: string | null;
  mode: "in_person" | "online";
  status: FixtureStatus;
  homeTotal: number | null;
  awayTotal: number | null;
  winnerPairId: string | null;
  completedAt: string | null;
  rounds: { round_no: number; home_points: number; away_points: number }[];
}

export interface SeasonBoard {
  season: Season;
  pairs: PairView[];
  fixtures: FixtureView[];
  standings: StandingRow[];
}

export async function getActiveSeason(db: SupabaseClient): Promise<Season | null> {
  const { data } = await db
    .from("seasons")
    .select("id, name, status, rounds_per_match, points_win, points_draw, points_loss")
    .eq("status", "active")
    .maybeSingle();
  return (data as Season | null) ?? null;
}

export async function loadSeasonBoard(db: SupabaseClient, season: Season): Promise<SeasonBoard> {
  const [pairsRes, membersRes, fixturesRes] = await Promise.all([
    db.from("pairs").select("id, name").eq("season_id", season.id).order("name"),
    db
      .from("pair_members")
      .select("pair_id, seat, player:profiles(id, display_name, code)")
      .eq("season_id", season.id),
    db
      .from("fixtures")
      .select(
        "id, matchday, home_pair_id, away_pair_id, scheduled_at, venue, mode, status, home_total, away_total, winner_pair_id, completed_at, fixture_rounds(round_no, home_points, away_points)",
      )
      .eq("season_id", season.id)
      .order("matchday")
      .order("scheduled_at", { ascending: true, nullsFirst: false }),
  ]);

  for (const r of [pairsRes, membersRes, fixturesRes]) if (r.error) throw new Error(r.error.message);

  type MemberRow = {
    pair_id: string;
    seat: number;
    player: { id: string; display_name: string; code: string } | null;
  };
  const members = (membersRes.data ?? []) as unknown as MemberRow[];

  const pairs: PairView[] = (pairsRes.data ?? []).map((p) => ({
    id: p.id as string,
    name: p.name as string,
    members: members
      .filter((m) => m.pair_id === p.id && m.player)
      .sort((a, b) => a.seat - b.seat)
      .map((m) => ({ id: m.player!.id, name: m.player!.display_name, code: m.player!.code, seat: m.seat })),
  }));
  const nameOf = new Map(pairs.map((p) => [p.id, p.name]));

  type FixtureRow = {
    id: string;
    matchday: number;
    home_pair_id: string;
    away_pair_id: string;
    scheduled_at: string | null;
    venue: string | null;
    mode: "in_person" | "online";
    status: FixtureStatus;
    home_total: number | null;
    away_total: number | null;
    winner_pair_id: string | null;
    completed_at: string | null;
    fixture_rounds: { round_no: number; home_points: number; away_points: number }[];
  };

  const fixtures: FixtureView[] = ((fixturesRes.data ?? []) as FixtureRow[]).map((f) => ({
    id: f.id,
    matchday: f.matchday,
    homePairId: f.home_pair_id,
    awayPairId: f.away_pair_id,
    homeName: nameOf.get(f.home_pair_id) ?? "—",
    awayName: nameOf.get(f.away_pair_id) ?? "—",
    scheduledAt: f.scheduled_at,
    venue: f.venue,
    mode: f.mode,
    status: f.status,
    homeTotal: f.home_total,
    awayTotal: f.away_total,
    winnerPairId: f.winner_pair_id,
    completedAt: f.completed_at,
    rounds: [...(f.fixture_rounds ?? [])].sort((a, b) => a.round_no - b.round_no),
  }));

  const standings = computeStandings(
    pairs.map((p) => ({ id: p.id, name: p.name, members: p.members.map((m) => m.name) })),
    fixtures,
    { win: season.points_win, draw: season.points_draw, loss: season.points_loss },
  );

  return { season, pairs, fixtures, standings };
}
