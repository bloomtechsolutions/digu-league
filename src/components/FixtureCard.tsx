import Link from "next/link";
import type { FixtureView } from "@/lib/data";
import { formatWhen } from "@/lib/format";

const statusStyle: Record<FixtureView["status"], string> = {
  scheduled: "bg-sand-100 text-lagoon-900",
  in_progress: "bg-coral-500 text-white",
  completed: "bg-lagoon-100 text-lagoon-900",
  void: "bg-ink/10 text-ink line-through",
};
const statusText: Record<FixtureView["status"], string> = {
  scheduled: "Scheduled",
  in_progress: "Live",
  completed: "Final",
  void: "Void",
};

export function FixtureCard({ f, href, highlightPairId }: { f: FixtureView; href?: string; highlightPairId?: string }) {
  const done = f.status === "completed";
  const side = (id: string, name: string, total: number | null) => (
    <div className={`flex items-center justify-between gap-2 ${id === highlightPairId ? "font-bold" : ""}`}>
      <span className={`truncate ${done && f.winnerPairId === id ? "text-lagoon-800 font-bold" : ""}`}>{name}</span>
      <span className="tabular-nums font-bold">{done ? total : ""}</span>
    </div>
  );
  const body = (
    <div className="card p-3 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="opacity-60">
          MD {f.matchday} · {f.mode === "online" ? "Online" : "In person"}
          {f.venue ? ` · ${f.venue}` : ""}
        </span>
        <span className={`pill ${statusStyle[f.status]}`}>{statusText[f.status]}</span>
      </div>
      {side(f.homePairId, f.homeName, f.homeTotal)}
      {side(f.awayPairId, f.awayName, f.awayTotal)}
      <div className="text-xs opacity-60">{formatWhen(f.scheduledAt)}</div>
    </div>
  );
  return href ? <Link href={href} className="block active:scale-[0.99] transition">{body}</Link> : body;
}
