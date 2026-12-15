import Link from "next/link";
import { createSupabaseServer } from "@/lib/supabase/server";
import { getActiveSeason, loadSeasonBoard, type FixtureView } from "@/lib/data";
import { FixtureCard } from "@/components/FixtureCard";

const filters = [
  { key: "todo", label: "To play" },
  { key: "done", label: "Played" },
  { key: "all", label: "All" },
] as const;

export default async function FixturesPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show = "todo" } = await searchParams;
  const db = await createSupabaseServer();
  const season = await getActiveSeason(db);
  if (!season) return <div className="card p-4 text-sm">No active season.</div>;
  const board = await loadSeasonBoard(db, season);
  if (board.fixtures.length === 0) {
    return <div className="card p-4 text-sm">No fixtures yet. Generate them from the <Link href="/admin" className="underline font-semibold">Season</Link> tab.</div>;
  }

  const keep = (f: FixtureView) =>
    show === "all" ? true : show === "done" ? f.status === "completed" || f.status === "void" : f.status === "scheduled" || f.status === "in_progress";
  const byDay = new Map<number, FixtureView[]>();
  for (const f of board.fixtures.filter(keep)) {
    byDay.set(f.matchday, [...(byDay.get(f.matchday) ?? []), f]);
  }

  return (
    <>
      <div className="flex gap-2">
        {filters.map((f) => (
          <Link key={f.key} href={`?show=${f.key}`} className={f.key === show ? "btn-primary" : "btn-ghost"}>
            {f.label} ({board.fixtures.filter((x) => (f.key === "all" ? true : f.key === "done" ? x.status === "completed" || x.status === "void" : x.status === "scheduled" || x.status === "in_progress")).length})
          </Link>
        ))}
      </div>
      {[...byDay.entries()].map(([day, list]) => (
        <details key={day} open className="card p-3">
          <summary className="cursor-pointer font-bold min-h-8">
            Matchday {day} <span className="opacity-60 font-normal">· {list.length}</span>
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {list.map((f) => <FixtureCard key={f.id} f={f} href={`/admin/fixtures/${f.id}`} />)}
          </div>
        </details>
      ))}
      {byDay.size === 0 && <div className="card p-4 text-sm opacity-70">Nothing here.</div>}
    </>
  );
}
