import Link from "next/link";
import { requirePlayer } from "@/lib/auth";
import { createSupabaseServer } from "@/lib/supabase/server";
import { getActiveSeason, loadSeasonBoard } from "@/lib/data";
import { formatWhen } from "@/lib/format";
import { StandingsTable } from "@/components/StandingsTable";
import { FixtureCard } from "@/components/FixtureCard";
import { AutoRefresh } from "@/components/AutoRefresh";
import { signOut } from "@/app/login/actions";
import { HomeActions, type LeagueMatch } from "./HomeActions";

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
  const online = upcoming.find((f) => f.mode === "online" && f.status === "in_progress") ?? upcoming.find((f) => f.mode === "online");
  const match: LeagueMatch | null = online
    ? {
        fixtureId: online.id,
        label: `${online.homeName} vs ${online.awayName}`,
        when: online.status === "in_progress" ? `Matchday ${online.matchday}` : formatWhen(online.scheduledAt),
        live: online.status === "in_progress",
      }
    : null;
  const total = board?.fixtures.filter((f) => f.status !== "void").length ?? 0;
  const done = board?.fixtures.filter((f) => f.status === "completed").length ?? 0;
  const initials = me.display_name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div className="bg-casino min-h-dvh pb-10 text-white" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="mx-auto max-w-xl space-y-5 px-4 pt-4">
        {/* Profile bar */}
        <header className="flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-full bg-lagoon-500 text-lg font-black shadow-lg">{initials}</div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-black leading-tight">{me.display_name}</div>
            <div className="text-xs opacity-70">{myPair ? `${myPair.name} · with ${myPair.members.filter((m) => m.id !== me.id).map((m) => m.name).join("")}` : "Not in a pair yet"}</div>
          </div>
          {me.role === "admin" && <Link href="/admin" className="rounded-full bg-gold-400 px-3 py-2 text-sm font-black text-ink">Admin</Link>}
          <form action={signOut}><button className="grid h-10 w-10 place-items-center rounded-full bg-black/30" aria-label="Sign out" title="Sign out">⎋</button></form>
        </header>

        {/* League card */}
        <section className="rounded-3xl border-2 border-gold-400/70 bg-gradient-to-b from-[#6e2149] to-[#3a0f27] p-4 shadow-lg">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] font-black uppercase tracking-[0.2em] text-gold-300">Digu League</div>
              <div className="text-lg font-black">{board?.season.name ?? "No season running"}</div>
            </div>
            {myRow && (
              <div className="text-right">
                <div className="text-4xl font-black leading-none tabular-nums">#{myRow.position}</div>
                <div className="text-xs opacity-75">{myRow.leaguePoints} pts · {myRow.played} played</div>
              </div>
            )}
          </div>
          {total > 0 && (
            <div className="mt-3">
              <div className="h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-gold-400" style={{ width: `${(done / total) * 100}%` }} /></div>
              <div className="mt-1 text-[11px] opacity-70">{done} of {total} matches played</div>
            </div>
          )}
        </section>

        <HomeActions match={match} />

        {upcoming.filter((f) => f.id !== online?.id).length > 0 && (
          <section className="space-y-2">
            <h2 className="text-sm font-black uppercase tracking-widest opacity-80">Coming up</h2>
            <div className="grid gap-2 text-ink sm:grid-cols-2">
              {upcoming.filter((f) => f.id !== online?.id).slice(0, 4).map((f) => <FixtureCard key={f.id} f={f} highlightPairId={myPair?.id} />)}
            </div>
          </section>
        )}

        {board && (
          <details className="rounded-3xl bg-white text-ink" open={!!myPair}>
            <summary className="flex cursor-pointer items-center justify-between p-4 font-black">
              <span>Standings</span>
              <span className="text-xs font-normal opacity-60"><AutoRefresh seconds={30} /></span>
            </summary>
            <div className="px-2 pb-3">
              <StandingsTable rows={board.standings} highlightPairId={myPair?.id} />
              <p className="px-2 text-[11px] opacity-60">Win 2 · Draw 1 · Loss 0 · Ties split on total game points (GP)</p>
            </div>
          </details>
        )}

        {played.length > 0 && (
          <details className="rounded-3xl bg-white/10">
            <summary className="cursor-pointer p-4 font-black">Your results ({played.length})</summary>
            <div className="grid gap-2 px-3 pb-3 text-ink sm:grid-cols-2">
              {played.map((f) => <FixtureCard key={f.id} f={f} highlightPairId={myPair?.id} />)}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}
