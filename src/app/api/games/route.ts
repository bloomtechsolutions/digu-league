import { handler } from "@/lib/api";
import { createSupabaseAdmin } from "@/lib/supabase/server";
import { ApiError, newJoinCode } from "@/lib/game/server";

/** Create a casual (practice/friendly) table. Doesn't count for the league. */
export const POST = handler(async (me) => {
  const db = createSupabaseAdmin();
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: game, error } = await db
      .from("games")
      .insert({ kind: "casual", join_code: newJoinCode(), host_id: me.id, rounds_total: 3 })
      .select("id")
      .single();
    if (error?.code === "23505") continue; // code collision, try another
    if (error || !game) throw new ApiError(500, error?.message ?? "Could not create the table.");
    const now = new Date().toISOString();
    await db.from("game_seats").insert(
      [0, 1, 2, 3].map((seat) => ({ game_id: game.id, seat, player_id: seat === 0 ? me.id : null, joined_at: seat === 0 ? now : null })),
    );
    await db.from("game_hands").insert([0, 1, 2, 3].map((seat) => ({ game_id: game.id, seat, player_id: seat === 0 ? me.id : null })));
    return { id: game.id };
  }
  throw new ApiError(500, "Could not create the table.");
});
