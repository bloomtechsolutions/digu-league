import Link from "next/link";
import { createSupabaseServer } from "@/lib/supabase/server";
import { getActiveSeason, loadSeasonBoard } from "@/lib/data";
import { deletePair } from "../actions";
import { CreatePairForm } from "./CreatePairForm";

export default async function PairsPage() {
  const db = await createSupabaseServer();
  const season = await getActiveSeason(db);
  if (!season) {
    return <div className="card p-4 text-sm">Start a season on the <Link href="/admin" className="underline font-semibold">Season</Link> tab first.</div>;
  }
  const board = await loadSeasonBoard(db, season);
  const locked = board.fixtures.length > 0;
  const paired = new Set(board.pairs.flatMap((p) => p.members.map((m) => m.id)));
  const { data: players } = await db
    .from("profiles")
    .select("id, display_name")
    .eq("active", true)
    .order("display_name");
  const available = (players ?? []).filter((p) => !paired.has(p.id)).map((p) => ({ id: p.id, name: p.display_name }));

  return (
    <>
      {locked ? (
        <div className="card p-4 text-sm">Fixtures are generated, so pairs are locked for {season.name}.</div>
      ) : available.length >= 2 ? (
        <CreatePairForm players={available} />
      ) : (
        <div className="card p-4 text-sm">
          {available.length} unpaired player{available.length === 1 ? "" : "s"}.{" "}
          <Link href="/admin/players" className="underline font-semibold">Add players</Link> to make more pairs.
        </div>
      )}

      <section className="card p-4">
        <h2 className="font-bold mb-2">Pairs ({board.pairs.length})</h2>
        <ul className="divide-y divide-sand-200">
          {board.pairs.map((p) => (
            <li key={p.id} className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold">{p.name}</div>
                <div className="text-sm opacity-70">{p.members.map((m) => m.name).join(" & ")}</div>
              </div>
              {!locked && (
                <form action={deletePair}>
                  <input type="hidden" name="pair_id" value={p.id} />
                  <button className="btn-ghost">Remove</button>
                </form>
              )}
            </li>
          ))}
          {board.pairs.length === 0 && <li className="py-3 text-sm opacity-70">No pairs yet.</li>}
        </ul>
        {!locked && available.length === 1 && (
          <p className="mt-2 text-sm text-coral-600">One player is left without a partner.</p>
        )}
      </section>
    </>
  );
}
