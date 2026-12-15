import "server-only";
import { randomInt } from "node:crypto";
import { createSupabaseAdmin } from "@/lib/supabase/server";
import { shuffle } from "./cards";
import { applyAction, markActive, newGame, publicView, tick, MoveError, type Action, type GameState } from "./engine";

export const rng = (max: number) => randomInt(0, max);

const BOT_NAMES = ["Ali", "Aishath", "Hassan", "Mariyam", "Ibrahim", "Fathimath"];

export interface GameRow {
  id: string;
  kind: "fixture" | "casual";
  fixture_id: string | null;
  join_code: string | null;
  host_id: string | null;
  status: "waiting" | "playing" | "finished" | "abandoned";
  rounds_total: number;
  version: number;
}
export interface SeatRow {
  seat: number;
  player_id: string | null;
  is_bot: boolean;
  bot_name: string | null;
  joined_at: string | null;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function loadGame(gameId: string) {
  const db = createSupabaseAdmin();
  const [g, seats, st] = await Promise.all([
    db.from("games").select("id, kind, fixture_id, join_code, host_id, status, rounds_total, version").eq("id", gameId).maybeSingle(),
    db.from("game_seats").select("seat, player_id, is_bot, bot_name, joined_at").eq("game_id", gameId).order("seat"),
    db.from("game_state").select("state, version").eq("game_id", gameId).maybeSingle(),
  ]);
  if (!g.data) throw new ApiError(404, "Table not found.");
  return {
    game: g.data as GameRow,
    seats: (seats.data ?? []) as SeatRow[],
    state: (st.data?.state ?? null) as GameState | null,
    version: (st.data?.version ?? 0) as number,
  };
}

async function persist(game: GameRow, expectedVersion: number, state: GameState) {
  const db = createSupabaseAdmin();
  const status = state.phase === "finished" ? "finished" : "playing";
  const { error } = await db.rpc("apply_game_state", {
    p_game_id: game.id,
    p_expected_version: expectedVersion,
    p_state: state,
    p_public: publicView(state),
    p_hands: state.hands,
    p_status: status,
  });
  if (error) {
    if (error.message.includes("version_conflict")) throw new ApiError(409, "The table moved on — refreshing.");
    throw new ApiError(500, error.message);
  }
  if (status === "finished" && game.kind === "fixture" && game.fixture_id) {
    // Seats 0 & 2 are the home pair (team 0); seats 1 & 3 the away pair.
    const rounds = state.results.map((r) => ({ round_no: r.round, home: r.teamPoints[0], away: r.teamPoints[1] }));
    const { error: resErr } = await db.rpc("record_online_result", {
      p_fixture_id: game.fixture_id,
      p_rounds: rounds,
      p_game_id: game.id,
    });
    if (resErr) console.error("record_online_result failed", resErr.message);
  }
}

/** Deal round 1. Empty seats become bots (casual tables only). */
export async function startGame(gameId: string) {
  const db = createSupabaseAdmin();
  const { game, seats, version } = await loadGame(gameId);
  if (game.status !== "waiting" || version !== 0) return;

  const empty = seats.filter((s) => !s.player_id && !s.is_bot);
  if (empty.length && game.kind === "fixture") throw new ApiError(400, "All four players must join first.");
  const names = shuffle(BOT_NAMES, rng);
  for (const [i, s] of empty.entries()) {
    await db.from("game_seats").update({ is_bot: true, bot_name: names[i], joined_at: new Date().toISOString() })
      .eq("game_id", gameId).eq("seat", s.seat);
    s.is_bot = true;
  }

  const state = newGame({
    roundsTotal: game.rounds_total,
    bots: [0, 1, 2, 3].map((i) => seats.find((s) => s.seat === i)?.is_bot ?? true),
    now: Date.now(),
    rng,
  });
  await persist(game, 0, state);
  if (game.kind === "fixture" && game.fixture_id) await db.rpc("set_fixture_live", { p_fixture_id: game.fixture_id });
}

export async function playMove(gameId: string, userId: string, action: Action) {
  const { game, seats, state, version } = await loadGame(gameId);
  if (!state || game.status !== "playing") throw new ApiError(400, "The game isn't running.");
  const seat = seats.find((s) => s.player_id === userId)?.seat;
  if (seat === undefined) throw new ApiError(403, "You're not seated at this table.");
  try {
    const nextState = applyAction(markActive(state, seat), seat, action, Date.now(), rng);
    await persist(game, version, nextState);
  } catch (e) {
    if (e instanceof MoveError) throw new ApiError(400, e.message);
    throw e;
  }
}

/** Advance a due deadline (bot move, timeout, next deal). Safe to call from every client. */
export async function runTick(gameId: string, userId: string) {
  const { game, seats, state, version } = await loadGame(gameId);
  if (!seats.some((s) => s.player_id === userId)) throw new ApiError(403, "You're not seated at this table.");
  if (!state || game.status !== "playing") return false;
  const nextState = tick(state, Date.now(), rng);
  if (!nextState) return false;
  try {
    await persist(game, version, nextState);
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) return false; // another client already advanced it
    throw e;
  }
  return true;
}

export function newJoinCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[rng(alphabet.length)]).join("");
}
