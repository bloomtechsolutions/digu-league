import { createSupabaseServer } from "@/lib/supabase/server";
import { getActiveSeason } from "@/lib/data";
import { requireAdmin } from "@/lib/auth";
import { setPlayerActive } from "../actions";
import { AddPlayerForm, ResetPinButton } from "./PlayerForms";

export default async function PlayersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await requireAdmin();
  const { q = "" } = await searchParams;
  const db = await createSupabaseServer();
  const season = await getActiveSeason(db);

  const [{ data: players }, { data: members }] = await Promise.all([
    db.from("profiles").select("id, code, display_name, role, active").order("display_name"),
    season
      ? db.from("pair_members").select("player_id, pair:pairs(name)").eq("season_id", season.id)
      : Promise.resolve({ data: [] as { player_id: string; pair: { name: string } | null }[] }),
  ]);
  const pairOf = new Map(
    ((members ?? []) as unknown as { player_id: string; pair: { name: string } | null }[]).map((m) => [
      m.player_id,
      m.pair?.name,
    ]),
  );
  const term = q.trim().toLowerCase();
  const list = (players ?? []).filter(
    (p) => !term || p.display_name.toLowerCase().includes(term) || p.code.toLowerCase().includes(term),
  );

  return (
    <>
      <AddPlayerForm />
      <section className="card p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-bold">Players ({players?.length ?? 0})</h2>
          <form className="w-48"><input name="q" defaultValue={q} className="input" placeholder="Search" /></form>
        </div>
        <ul className="divide-y divide-sand-200">
          {list.map((p) => (
            <li key={p.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
              <div className={p.active ? "" : "opacity-50"}>
                <div className="font-semibold">
                  {p.display_name}{" "}
                  {p.role === "admin" && <span className="pill bg-coral-500 text-white">Admin</span>}
                  {!p.active && <span className="pill bg-ink/10">Inactive</span>}
                </div>
                <div className="text-xs opacity-70 font-mono">
                  {p.code}
                  {pairOf.get(p.id) ? ` · ${pairOf.get(p.id)}` : season ? " · no pair yet" : ""}
                </div>
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <ResetPinButton playerId={p.id} />
                {p.id !== me.id && (
                  <form action={setPlayerActive}>
                    <input type="hidden" name="player_id" value={p.id} />
                    <input type="hidden" name="active" value={String(!p.active)} />
                    <button className="btn-ghost">{p.active ? "Deactivate" : "Activate"}</button>
                  </form>
                )}
              </div>
            </li>
          ))}
          {list.length === 0 && <li className="py-3 text-sm opacity-70">No players found.</li>}
        </ul>
      </section>
    </>
  );
}
