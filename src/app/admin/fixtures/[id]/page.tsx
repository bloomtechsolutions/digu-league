import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServer } from "@/lib/supabase/server";
import { getActiveSeason, loadSeasonBoard } from "@/lib/data";
import { formatWhen, isoToLocalInput } from "@/lib/format";
import { ResultForm, ScheduleForm, VoidForm } from "./FixtureForms";

export default async function FixturePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await createSupabaseServer();
  const season = await getActiveSeason(db);
  if (!season) notFound();
  const board = await loadSeasonBoard(db, season);
  const f = board.fixtures.find((x) => x.id === id);
  if (!f) notFound();
  const members = (pairId: string) =>
    board.pairs.find((p) => p.id === pairId)?.members.map((m) => m.name).join(" & ") ?? "";

  const { data: history } = await db
    .from("audit_log")
    .select("id, action, details, created_at, actor:profiles(display_name)")
    .eq("entity", "fixture")
    .eq("entity_id", id)
    .order("created_at", { ascending: false })
    .limit(10);

  return (
    <>
      <Link href="/admin/fixtures" className="text-sm underline">← Fixtures</Link>
      <section className="card p-4">
        <p className="text-xs opacity-60">Matchday {f.matchday} · {formatWhen(f.scheduledAt)}</p>
        <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
          <div><div className="font-black text-lg">{f.homeName}</div><div className="text-xs opacity-70">{members(f.homePairId)}</div></div>
          <div className="text-2xl font-black tabular-nums">{f.status === "completed" ? `${f.homeTotal} – ${f.awayTotal}` : "vs"}</div>
          <div><div className="font-black text-lg">{f.awayName}</div><div className="text-xs opacity-70">{members(f.awayPairId)}</div></div>
        </div>
        {f.status === "void" && <p className="mt-2 text-center text-sm text-coral-600 font-semibold">This match is void.</p>}
      </section>

      {f.status !== "void" && (
        <ResultForm
          key={f.rounds.map((r) => `${r.home_points}:${r.away_points}`).join("|") || "new"}
          fixtureId={f.id}
          rounds={season.rounds_per_match}
          homeName={f.homeName}
          awayName={f.awayName}
          existing={f.rounds}
          completed={f.status === "completed"}
        />
      )}
      <ScheduleForm
        fixtureId={f.id}
        scheduledAt={isoToLocalInput(f.scheduledAt)}
        venue={f.venue ?? ""}
        mode={f.mode}
        status={f.status}
      />
      <VoidForm fixtureId={f.id} isVoid={f.status === "void"} />

      {history && history.length > 0 && (
        <section className="card p-4">
          <h2 className="font-bold mb-2">History</h2>
          <ul className="space-y-1 text-sm">
            {(history as unknown as { id: number; action: string; details: { reason?: string }; created_at: string; actor: { display_name: string } | null }[]).map((h) => (
              <li key={h.id}>
                <span className="opacity-60">{formatWhen(h.created_at)}</span> · {h.actor?.display_name ?? "System"} ·{" "}
                {h.action.replace(".", " ")}
                {h.details?.reason ? ` — “${h.details.reason}”` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
