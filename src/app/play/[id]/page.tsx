import { notFound } from "next/navigation";
import { requirePlayer } from "@/lib/auth";
import { createSupabaseServer } from "@/lib/supabase/server";
import { Table, type TableSnapshot } from "@/components/game/Table";
import type { PublicView } from "@/lib/game/engine";

export const dynamic = "force-dynamic";

export default async function GamePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requirePlayer();
  const db = await createSupabaseServer();

  const [g, seats, hands, msgs] = await Promise.all([
    db.from("games").select("id, kind, status, join_code, host_id, fixture_id, public_state").eq("id", id).maybeSingle(),
    db.from("game_seats").select("seat, player_id, is_bot, bot_name, joined_at, player:profiles(display_name)").eq("game_id", id).order("seat"),
    db.from("game_hands").select("seat, cards").eq("game_id", id),
    db.from("game_messages").select("id, player_id, body, created_at").eq("game_id", id).order("id", { ascending: false }).limit(40),
  ]);
  if (!g.data) notFound(); // RLS: only seated players and admins can read the table

  let title = "Friendly table";
  if (g.data.fixture_id) {
    const { data: fx } = await db
      .from("fixtures")
      .select("matchday, home:pairs!fixtures_home_pair_id_fkey(name), away:pairs!fixtures_away_pair_id_fkey(name)")
      .eq("id", g.data.fixture_id)
      .maybeSingle();
    const f = fx as unknown as { matchday: number; home: { name: string }; away: { name: string } } | null;
    if (f) title = `MD ${f.matchday} · ${f.home.name} vs ${f.away.name}`;
  }

  const snapshot: TableSnapshot = {
    status: g.data.status,
    view: g.data.public_state as PublicView | null,
    seats: ((seats.data ?? []) as unknown as {
      seat: number; player_id: string | null; is_bot: boolean; bot_name: string | null; joined_at: string | null;
      player: { display_name: string } | null;
    }[]).map((s) => ({
      seat: s.seat,
      playerId: s.player_id,
      name: s.is_bot ? `${s.bot_name ?? "Bot"} (bot)` : s.player?.display_name ?? "Empty seat",
      isBot: s.is_bot,
      joined: !!s.joined_at,
    })),
    hand: ((hands.data ?? [])[0]?.cards as string[] | undefined) ?? [],
    messages: [...(msgs.data ?? [])].reverse(),
  };

  return (
    <Table
      gameId={id}
      meId={me.id}
      kind={g.data.kind}
      title={title}
      joinCode={g.data.join_code}
      isHost={g.data.host_id === me.id}
      initial={snapshot}
      serverNow={Date.now()}
    />
  );
}
