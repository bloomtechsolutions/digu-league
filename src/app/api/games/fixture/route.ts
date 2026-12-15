import { handler, body } from "@/lib/api";
import { createSupabaseAdmin } from "@/lib/supabase/server";
import { ApiError, startGame } from "@/lib/game/server";

/**
 * Open (or rejoin) the table for an online league fixture.
 * Home pair sits in seats 0 & 2, away pair in 1 & 3 (partners opposite).
 * The deal starts automatically once all four have joined.
 */
export const POST = handler(async (me, req) => {
  const { fixtureId } = await body<{ fixtureId: string }>(req);
  if (!fixtureId) throw new ApiError(400, "Missing fixture.");
  const db = createSupabaseAdmin();

  const { data: fx } = await db
    .from("fixtures")
    .select("id, mode, status, home_pair_id, away_pair_id, season:seasons(rounds_per_match)")
    .eq("id", fixtureId)
    .maybeSingle();
  if (!fx) throw new ApiError(404, "Fixture not found.");
  if (fx.mode !== "online") throw new ApiError(400, "This match is set to be played in person.");

  const { data: members } = await db
    .from("pair_members")
    .select("pair_id, player_id, seat")
    .in("pair_id", [fx.home_pair_id, fx.away_pair_id]);
  const seatOf = (pairId: string, pairSeat: number) => {
    const base = pairId === fx.home_pair_id ? 0 : 1;
    return base + (pairSeat - 1) * 2; // home: 0,2  away: 1,3
  };
  const seating = (members ?? []).map((m) => ({ seat: seatOf(m.pair_id, m.seat), player_id: m.player_id as string }));
  if (!seating.some((s) => s.player_id === me.id)) throw new ApiError(403, "You're not playing in this match.");

  let { data: game } = await db.from("games").select("id, status").eq("fixture_id", fx.id).maybeSingle();
  if (!game) {
    if (fx.status !== "scheduled" && fx.status !== "in_progress") throw new ApiError(400, "This match is already finished.");
    const rounds = (fx.season as unknown as { rounds_per_match: number } | null)?.rounds_per_match ?? 3;
    const { data: created, error } = await db
      .from("games")
      .insert({ kind: "fixture", fixture_id: fx.id, rounds_total: rounds })
      .select("id, status")
      .single();
    if (error?.code === "23505") {
      ({ data: game } = await db.from("games").select("id, status").eq("fixture_id", fx.id).single());
    } else if (error || !created) {
      throw new ApiError(500, error?.message ?? "Could not open the table.");
    } else {
      game = created;
      await db.from("game_seats").insert(seating.map((s) => ({ game_id: created.id, seat: s.seat, player_id: s.player_id })));
      await db.from("game_hands").insert(seating.map((s) => ({ game_id: created.id, seat: s.seat, player_id: s.player_id })));
    }
  }
  if (!game) throw new ApiError(500, "Could not open the table.");

  await db.from("game_seats").update({ joined_at: new Date().toISOString() })
    .eq("game_id", game.id).eq("player_id", me.id).is("joined_at", null);

  if (game.status === "waiting") {
    const { count } = await db.from("game_seats").select("seat", { count: "exact", head: true })
      .eq("game_id", game.id).not("joined_at", "is", null);
    if (count === 4) await startGame(game.id);
  }
  return { id: game.id };
});
