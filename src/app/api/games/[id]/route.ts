import { handler, body } from "@/lib/api";
import { createSupabaseAdmin } from "@/lib/supabase/server";
import { ApiError, loadGame, playMove, runTick, startGame } from "@/lib/game/server";
import { isCard } from "@/lib/game/cards";

type Body = { type: string; from?: string; card?: string; give?: string; take?: string };

export const POST = handler(async (me, req, ctx) => {
  const { id } = await ctx.params;
  const b = await body<Body>(req);

  switch (b.type) {
    case "draw":
      if (b.from !== "stock" && b.from !== "discard") throw new ApiError(400, "Draw from stock or discard.");
      await playMove(id, me.id, { type: "draw", from: b.from });
      return { ok: true };
    case "discard":
    case "digu":
      if (!isCard(b.card)) throw new ApiError(400, "Pick a card.");
      await playMove(id, me.id, { type: b.type, card: b.card });
      return { ok: true };
    case "swap":
      if (!isCard(b.give) || !isCard(b.take)) throw new ApiError(400, "Pick one of your cards and one of your partner's.");
      await playMove(id, me.id, { type: "swap", give: b.give, take: b.take });
      return { ok: true };
    case "accept":
    case "reset":
    case "ready":
      await playMove(id, me.id, { type: b.type });
      return { ok: true };
    case "tick":
      return { advanced: await runTick(id, me.id) };
    case "start": {
      const { game } = await loadGame(id);
      if (game.kind !== "casual" || game.host_id !== me.id) throw new ApiError(403, "Only the host can start this table.");
      await startGame(id);
      return { ok: true };
    }
    case "cancel": {
      const { game } = await loadGame(id);
      if (game.kind !== "casual" || game.host_id !== me.id) throw new ApiError(403, "Only the host can close this table.");
      if (game.status !== "waiting") throw new ApiError(400, "The game has already started.");
      await createSupabaseAdmin().from("games").update({ status: "abandoned" }).eq("id", id);
      return { ok: true };
    }
    default:
      throw new ApiError(400, "Unknown action.");
  }
});
