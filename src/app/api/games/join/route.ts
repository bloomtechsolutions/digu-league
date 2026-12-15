import { handler, body } from "@/lib/api";
import { createSupabaseAdmin } from "@/lib/supabase/server";
import { ApiError } from "@/lib/game/server";

/** Join a casual table by its 6-character code. */
export const POST = handler(async (me, req) => {
  const { code } = await body<{ code: string }>(req);
  const joinCode = String(code ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(joinCode)) throw new ApiError(400, "Table codes are 6 characters.");
  const db = createSupabaseAdmin();
  const { data: game } = await db.from("games").select("id, status").eq("join_code", joinCode).maybeSingle();
  if (!game) throw new ApiError(404, "No table with that code.");

  const { data: seats } = await db.from("game_seats").select("seat, player_id, is_bot").eq("game_id", game.id).order("seat");
  if (seats?.some((s) => s.player_id === me.id)) return { id: game.id };
  if (game.status !== "waiting") throw new ApiError(400, "That game has already started.");

  for (const s of seats ?? []) {
    if (s.player_id || s.is_bot) continue;
    // Conditional update: only succeeds if the seat is still free.
    const { data: taken } = await db
      .from("game_seats")
      .update({ player_id: me.id, joined_at: new Date().toISOString() })
      .eq("game_id", game.id).eq("seat", s.seat).is("player_id", null).eq("is_bot", false)
      .select("seat");
    if (taken?.length) {
      await db.from("game_hands").update({ player_id: me.id }).eq("game_id", game.id).eq("seat", s.seat);
      return { id: game.id };
    }
  }
  throw new ApiError(400, "That table is full.");
});
