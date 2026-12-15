import Link from "next/link";
import { requirePlayer } from "@/lib/auth";
import { createSupabaseServer } from "@/lib/supabase/server";
import { getActiveSeason, loadSeasonBoard } from "@/lib/data";
import { Brand } from "@/components/Brand";
import { StandingsTable } from "@/components/StandingsTable";
import { FixtureCard } from "@/components/FixtureCard";
import { AutoRefresh } from "@/components/AutoRefresh";
import { signOut } from "@/app/login/actions";

export default async function Home() {
  const me = await requirePlayer();
  const db = await createSupabaseServer();
  const season = await getActiveSeason(db);
  const board = season ? await loadSeasonBoard(db, season) : null;
  const myPair = board?.pairs.find((p) => p.members.some((m) => m.id === me.id));
  const myRow = board?.standings.find((r) => r.pairId === myPair?.id);
  const mine = board?.fixtures.filter((f) => myPair && (f.homePairId === myPair.id || f.awayPairId === myPair.id)) ?? [];
  const upcoming = mine.filter((f) => f.status === "scheduled" || f.status === "in_progress");
  const played = mine.filter((f) => f.status === "completed").reverse();

  return (
    <div className="min-h-dvh pb-16">
      <header className="bg-lagoon-900 text-sand-50">
        <div className="mx-auto max-w-3xl px-4 py-4 flex items-center justify-between">
          <Brand />
          <div className="flex items-center gap-3 text-sm">
            {me.role === "admin" && <Link href="/admin" className="btn-coral min-h-9 px-3">Admin</Link>}
            <form action={signOut}><button className="opacity-80">Sign out</button></form>
          </div>
        </div>
        <div className="mx-auto max-w-3xl px-4 pb-5">
          <p className="text-sm opacity-70">Hi {me.display_name}</p>
          {myPair ? (
            <div className="mt-1 flex items-end justify-between gap-3">
              <div>
                <div className="text-2xl font-black">{myPair.name}</div>
                <div className="text-sm opacity-70">{myPair.members.map((m) => m.name).join(" & ")}</div>
              </div>
              {myRow && (
                <div className="text-right">
                  <div className="text-3xl font-black tabular-nums">#{myRow.position}</div>
                  <div className="text-xs opacity-70">{myRow.leaguePoints} pts · {myRow.played} played</div>
                </div>
              )}
            </div>
          ) : (
            <p className="mt-1 font-semibold">{season ? "You're not in a pair this season yet." : "No season is running yet."}</p>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-3xl p-4 space-y-5">
        <Link href="/play" className="btn-coral w-full text-base">Play online</Link>
        {upcoming.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-bold">Your next matches</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {upcoming.slice(0, 4).map((f) => <FixtureCard key={f.id} f={f} highlightPairId={myPair?.id} />)}
            </div>
          </section>
        )}

        {board && (
          <section className="card p-2">
            <div className="flex items-center justify-between px-2 pt-2">
              <h2 className="font-bold">{board.season.name}</h2>
              <span className="text-xs opacity-60"><AutoRefresh seconds={30} /></span>
            </div>
            <StandingsTable rows={board.standings} highlightPairId={myPair?.id} />
            <p className="px-2 pb-2 text-xs opacity-60">Win 2 · Draw 1 · Loss 0 · Ties split on total game points (GP).</p>
          </section>
        )}

        {played.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-bold">Your results</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {played.map((f) => <FixtureCard key={f.id} f={f} highlightPairId={myPair?.id} />)}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
