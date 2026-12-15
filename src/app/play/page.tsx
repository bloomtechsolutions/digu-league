import Link from "next/link";
import { requirePlayer } from "@/lib/auth";
import { createSupabaseServer } from "@/lib/supabase/server";
import { getActiveSeason, loadSeasonBoard } from "@/lib/data";
import { formatWhen } from "@/lib/format";
import { Brand } from "@/components/Brand";
import { CasualTableActions, OpenFixtureButton } from "./LobbyActions";

export default async function PlayLobby() {
  const me = await requirePlayer();
  const db = await createSupabaseServer();
  const season = await getActiveSeason(db);
  const board = season ? await loadSeasonBoard(db, season) : null;
  const myPair = board?.pairs.find((p) => p.members.some((m) => m.id === me.id));
  const online = (board?.fixtures ?? []).filter(
    (f) => f.mode === "online" && (f.status === "scheduled" || f.status === "in_progress") &&
      myPair && (f.homePairId === myPair.id || f.awayPairId === myPair.id),
  );

  const { data: mySeats } = await db
    .from("game_seats")
    .select("game:games(id, kind, status, join_code, created_at)")
    .eq("player_id", me.id);
  type G = { id: string; kind: string; status: string; join_code: string | null; created_at: string };
  const tables = ((mySeats ?? []) as unknown as { game: G | null }[])
    .map((s) => s.game)
    .filter((g): g is G => !!g && g.kind === "casual" && (g.status === "waiting" || g.status === "playing"))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <div className="min-h-dvh pb-16">
      <header className="bg-lagoon-900 text-sand-50">
        <div className="mx-auto max-w-3xl px-4 py-4 flex items-center justify-between">
          <Brand />
          <Link href="/" className="text-sm opacity-80">← Home</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl p-4 space-y-5">
        <section className="space-y-2">
          <h2 className="font-bold">League matches online</h2>
          {online.length === 0 && (
            <p className="card p-4 text-sm opacity-70">No online league matches for your pair right now. The organiser sets which matches are played online.</p>
          )}
          {online.map((f) => (
            <div key={f.id} className="card p-4 space-y-3">
              <div className="flex items-center justify-between text-xs opacity-60">
                <span>Matchday {f.matchday}</span>
                <span>{formatWhen(f.scheduledAt)}</span>
              </div>
              <div className="font-bold text-lg">{f.homeName} <span className="opacity-50 font-normal">vs</span> {f.awayName}</div>
              <OpenFixtureButton fixtureId={f.id} label={f.status === "in_progress" ? "Rejoin table" : "Go to table"} />
            </div>
          ))}
        </section>

        <CasualTableActions />

        {tables.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-bold">Your open tables</h2>
            {tables.map((t) => (
              <Link key={t.id} href={`/play/${t.id}`} className="card p-4 flex items-center justify-between">
                <span className="font-mono tracking-widest">{t.join_code}</span>
                <span className="pill bg-sand-100">{t.status === "waiting" ? "Waiting" : "Playing"}</span>
              </Link>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
