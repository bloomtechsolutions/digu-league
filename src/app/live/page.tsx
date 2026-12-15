import { timingSafeEqual } from "node:crypto";
import { createSupabaseAdmin } from "@/lib/supabase/server";
import { getActiveSeason, loadSeasonBoard } from "@/lib/data";
import { Brand } from "@/components/Brand";
import { StandingsTable } from "@/components/StandingsTable";
import { AutoRefresh } from "@/components/AutoRefresh";
import { formatWhen, isToday } from "@/lib/format";

export const dynamic = "force-dynamic";

function keyOk(given: string | undefined) {
  const expected = process.env.LIVE_SCREEN_KEY;
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function LivePage({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  const { key } = await searchParams;
  if (!keyOk(key)) {
    return (
      <main className="min-h-dvh grid place-items-center bg-lagoon-950 text-sand-50 p-6 text-center">
        <div className="space-y-3">
          <Brand size="lg" />
          <p className="opacity-70">Open this screen with the live-screen link from the organiser.</p>
        </div>
      </main>
    );
  }

  const db = createSupabaseAdmin();
  const season = await getActiveSeason(db);
  const board = season ? await loadSeasonBoard(db, season) : null;

  const live = board?.fixtures.filter((f) => f.status === "in_progress") ?? [];
  const liveGames = new Map<string, { round: number; roundsTotal: number; totals: [number, number] }>();
  if (live.length) {
    const { data: games } = await db.from("games").select("fixture_id, public_state").in("fixture_id", live.map((f) => f.id));
    for (const g of games ?? []) {
      const v = g.public_state as { round: number; roundsTotal: number; totals: [number, number] } | null;
      if (v && g.fixture_id) liveGames.set(g.fixture_id, v);
    }
  }
  const today = board?.fixtures.filter((f) => f.status === "scheduled" && isToday(f.scheduledAt)) ?? [];
  const next = today.length
    ? today
    : (board?.fixtures.filter((f) => f.status === "scheduled" && f.scheduledAt) ?? [])
        .sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!))
        .slice(0, 4);
  const results = (board?.fixtures.filter((f) => f.status === "completed") ?? [])
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))
    .slice(0, 5);

  return (
    <main className="min-h-dvh bg-lagoon-950 text-sand-50 p-6 lg:p-10">
      <div className="flex items-center justify-between mb-6">
        <Brand size="lg" />
        <div className="text-right">
          <div className="text-2xl font-black">{board?.season.name ?? "No active season"}</div>
          <div className="text-sm opacity-60"><AutoRefresh seconds={15} /></div>
        </div>
      </div>
      {board && (
        <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
          <section className="rounded-3xl bg-lagoon-900 p-4">
            <h2 className="px-3 pb-2 text-sm font-bold uppercase tracking-widest text-coral-500">Standings</h2>
            <StandingsTable rows={board.standings} large />
          </section>
          <div className="space-y-6">
            {live.length > 0 && (
              <Panel title="Live now" accent>
                {live.map((f) => {
                  const g = liveGames.get(f.id);
                  return (
                    <Row key={f.id} left={f.homeName} right={f.awayName}
                      mid={g ? `${g.totals[0]} – ${g.totals[1]}` : "vs"}
                      sub={g ? `Online · round ${g.round} of ${g.roundsTotal}` : f.venue ?? ""} />
                  );
                })}
              </Panel>
            )}
            <Panel title={today.length ? "Today" : "Coming up"}>
              {next.length === 0 && <p className="opacity-60">No matches scheduled.</p>}
              {next.map((f) => <Row key={f.id} left={f.homeName} right={f.awayName} mid="vs" sub={`${formatWhen(f.scheduledAt)}${f.venue ? ` · ${f.venue}` : ""}`} />)}
            </Panel>
            <Panel title="Latest results">
              {results.length === 0 && <p className="opacity-60">No results yet.</p>}
              {results.map((f) => (
                <Row
                  key={f.id}
                  left={f.homeName}
                  right={f.awayName}
                  mid={`${f.homeTotal} – ${f.awayTotal}`}
                  winner={f.winnerPairId === f.homePairId ? "left" : f.winnerPairId === f.awayPairId ? "right" : undefined}
                  sub={`Matchday ${f.matchday}`}
                />
              ))}
            </Panel>
          </div>
        </div>
      )}
    </main>
  );
}

function Panel({ title, accent, children }: { title: string; accent?: boolean; children: React.ReactNode }) {
  return (
    <section className={`rounded-3xl p-5 ${accent ? "bg-coral-500" : "bg-lagoon-900"}`}>
      <h2 className={`text-sm font-bold uppercase tracking-widest mb-3 ${accent ? "" : "text-coral-500"}`}>{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function Row({ left, right, mid, sub, winner }: { left: string; right: string; mid: string; sub?: string; winner?: "left" | "right" }) {
  return (
    <div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-xl">
        <span className={`truncate ${winner === "left" ? "font-black" : winner ? "opacity-70" : "font-semibold"}`}>{left}</span>
        <span className="font-black tabular-nums">{mid}</span>
        <span className={`truncate text-right ${winner === "right" ? "font-black" : winner ? "opacity-70" : "font-semibold"}`}>{right}</span>
      </div>
      {sub && <div className="text-sm opacity-60 text-center">{sub}</div>}
    </div>
  );
}
