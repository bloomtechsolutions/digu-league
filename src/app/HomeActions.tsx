"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

async function post(url: string, data: object) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Something went wrong.");
  return json as { id: string };
}

export interface LeagueMatch {
  fixtureId: string;
  label: string;
  when: string;
  live: boolean;
}

/** The big buttons on the home screen. */
export function HomeActions({ match }: { match: LeagueMatch | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"" | "league" | "practice" | "create" | "join">("");
  const [err, setErr] = useState("");
  const [joinOpen, setJoinOpen] = useState(false);
  const [code, setCode] = useState("");

  const go = async (which: typeof busy, url: string, data: object) => {
    setBusy(which);
    setErr("");
    try {
      const { id } = await post(url, data);
      router.push(`/play/${id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy("");
    }
  };

  return (
    <div className="space-y-3">
      {match ? (
        <button
          className="block w-full rounded-3xl bg-gradient-to-br from-gold-300 to-gold-500 p-4 text-left text-ink shadow-lg active:scale-[0.99] disabled:opacity-70"
          disabled={!!busy}
          onClick={() => go("league", "/api/games/fixture", { fixtureId: match.fixtureId })}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-widest">{match.live ? "● Live now" : "League match"}</span>
            <span className="text-2xl" aria-hidden>▶</span>
          </div>
          <div className="mt-1 text-xl font-black leading-tight">{busy === "league" ? "Opening table…" : match.label}</div>
          <div className="text-sm opacity-80">{match.when} · tap to {match.live ? "rejoin" : "go to the table"}</div>
        </button>
      ) : (
        <div className="rounded-3xl border-2 border-dashed border-white/25 p-4 text-sm text-white/80">
          No online league match for you right now. The organiser picks which matches are played online.
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button
          className="rounded-3xl bg-white p-4 text-left text-ink shadow active:scale-[0.99] disabled:opacity-70"
          disabled={!!busy}
          onClick={() => go("practice", "/api/games", { practice: true })}
        >
          <div className="text-2xl" aria-hidden>🤖</div>
          <div className="mt-1 font-black leading-tight">{busy === "practice" ? "Dealing…" : "Practice"}</div>
          <div className="text-xs opacity-70">You + 3 bots, starts now</div>
        </button>
        <button
          className="rounded-3xl bg-white p-4 text-left text-ink shadow active:scale-[0.99] disabled:opacity-70"
          disabled={!!busy}
          onClick={() => go("create", "/api/games", {})}
        >
          <div className="text-2xl" aria-hidden>➕</div>
          <div className="mt-1 font-black leading-tight">{busy === "create" ? "Creating…" : "Create table"}</div>
          <div className="text-xs opacity-70">Invite friends with a code</div>
        </button>
      </div>

      {joinOpen ? (
        <form
          className="flex gap-2 rounded-3xl bg-white/10 p-2"
          onSubmit={(e) => {
            e.preventDefault();
            go("join", "/api/games/join", { code });
          }}
        >
          <input
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            maxLength={6}
            className="input flex-1 text-center font-mono text-lg uppercase tracking-[0.35em] text-ink"
            placeholder="CODE"
            aria-label="Table code"
          />
          <button className="btn-game btn-game-green" disabled={code.length !== 6 || !!busy}>{busy === "join" ? "Joining…" : "Join"}</button>
        </form>
      ) : (
        <button className="btn-game btn-game-plum w-full rounded-3xl" onClick={() => setJoinOpen(true)}>
          🔑 Join with code
        </button>
      )}
      {err && <p className="rounded-2xl bg-coral-500 px-3 py-2 text-sm font-semibold text-white" role="alert">{err}</p>}
    </div>
  );
}
