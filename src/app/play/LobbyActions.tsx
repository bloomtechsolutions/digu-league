"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

async function post(url: string, data: object) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Something went wrong.");
  return json;
}

export function OpenFixtureButton({ fixtureId, label }: { fixtureId: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="space-y-1">
      <button className="btn-coral w-full" disabled={busy} onClick={async () => {
        setBusy(true); setErr("");
        try { const { id } = await post("/api/games/fixture", { fixtureId }); router.push(`/play/${id}`); }
        catch (e) { setErr((e as Error).message); setBusy(false); }
      }}>{busy ? "Opening…" : label}</button>
      {err && <p className="text-sm text-coral-600">{err}</p>}
    </div>
  );
}

export function CasualTableActions() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"" | "new" | "join">("");
  const [err, setErr] = useState("");
  return (
    <div className="card p-4 space-y-3">
      <h2 className="font-bold">Friendly table</h2>
      <p className="text-sm opacity-70">Practise or play friends. Empty seats are filled with bots. Doesn&apos;t count for the league.</p>
      <button className="btn-primary w-full" disabled={!!busy} onClick={async () => {
        setBusy("new"); setErr("");
        try { const { id } = await post("/api/games", {}); router.push(`/play/${id}`); }
        catch (e) { setErr((e as Error).message); setBusy(""); }
      }}>{busy === "new" ? "Creating…" : "New table"}</button>
      <form className="flex gap-2" onSubmit={async (e) => {
        e.preventDefault(); setBusy("join"); setErr("");
        try { const { id } = await post("/api/games/join", { code }); router.push(`/play/${id}`); }
        catch (e2) { setErr((e2 as Error).message); setBusy(""); }
      }}>
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6}
          className="input uppercase tracking-[0.3em] font-mono" placeholder="CODE" aria-label="Table code" />
        <button className="btn-ghost" disabled={code.length !== 6 || !!busy}>{busy === "join" ? "Joining…" : "Join"}</button>
      </form>
      {err && <p className="text-sm text-coral-600">{err}</p>}
    </div>
  );
}
