import Link from "next/link";
import { createSupabaseServer } from "@/lib/supabase/server";
import { getActiveSeason, loadSeasonBoard } from "@/lib/data";
import { StandingsTable } from "@/components/StandingsTable";
import { CreateSeasonForm, GenerateFixturesForm } from "./SeasonForms";
import { completeSeason } from "./actions";

export default async function AdminHome() {
  const db = await createSupabaseServer();
  const season = await getActiveSeason(db);
  if (!season) return <CreateSeasonForm />;

  const board = await loadSeasonBoard(db, season);
  const total = board.fixtures.filter((f) => f.status !== "void").length;
  const done = board.fixtures.filter((f) => f.status === "completed").length;

  return (
    <>
      <section className="card p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-black">{season.name}</h1>
            <p className="text-sm opacity-70">
              {board.pairs.length} pairs · {done}/{total} matches played
            </p>
          </div>
          <Link href="/live" className="btn-ghost" target="_blank">Live screen ↗</Link>
        </div>
        {total > 0 && (
          <div className="mt-3 h-2 rounded-full bg-sand-100 overflow-hidden">
            <div className="h-full bg-lagoon-500" style={{ width: `${(done / total) * 100}%` }} />
          </div>
        )}
      </section>

      {board.fixtures.length === 0 && (
        board.pairs.length >= 2 ? (
          <GenerateFixturesForm pairCount={board.pairs.length} />
        ) : (
          <div className="card p-4 text-sm">
            Next: <Link href="/admin/players" className="font-semibold underline">add players</Link>, then{" "}
            <Link href="/admin/pairs" className="font-semibold underline">make at least two pairs</Link>.
          </div>
        )
      )}

      <section className="card p-2">
        <h2 className="px-2 pt-2 font-bold">Standings</h2>
        <StandingsTable rows={board.standings} />
      </section>

      {total > 0 && done === total && (
        <form action={completeSeason} className="card p-4 flex items-center justify-between gap-3">
          <input type="hidden" name="season_id" value={season.id} />
          <p className="text-sm">All matches are played. Close the season to start a new one.</p>
          <button className="btn-primary">Complete season</button>
        </form>
      )}
    </>
  );
}
