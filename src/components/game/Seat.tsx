import type { PublicView } from "@/lib/game/engine";
import { PlayingCard } from "./PlayingCard";

const initials = (name: string) =>
  name.replace(/\(bot\)/i, "").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "?";

/** A player around the table: avatar, countdown ring on their turn, card count. */
export function Seat({
  seat,
  name,
  isBot,
  view,
  serverNow,
  relation,
  compact,
  row,
}: {
  seat: number;
  name: string;
  isBot: boolean;
  view: PublicView;
  serverNow: number;
  relation: "partner" | "opponent" | "me";
  compact?: boolean;
  row?: boolean;
}) {
  const active = view.turnSeat === seat && (view.phase === "draw" || view.phase === "discard");
  const total = isBot || view.away[seat] ? 1300 : 45_000;
  const left = Math.max(0, view.deadline - serverNow);
  const frac = active ? Math.min(1, left / total) : 0;
  const size = compact ? 44 : 56;
  const r = size / 2 - 3;
  const circ = 2 * Math.PI * r;
  const team = relation === "opponent" ? "bg-coral-500" : "bg-lagoon-500";
  const ringColor = frac < 0.25 ? "#e76f51" : "#f2c14e";
  const count = view.handCounts[seat] ?? 0;
  const displayName = name.replace(/\s*\(bot\)/i, "");

  return (
    <div className={`flex items-center gap-1 text-center ${row ? "flex-row gap-3" : "flex-col"}`} aria-label={`${displayName}, ${relation}, ${count} cards${active ? ", playing now" : ""}`}>
      <div className="relative" style={{ width: size, height: size }}>
        <div className={`absolute inset-[3px] grid place-items-center rounded-full ${team} text-white font-black shadow-lg ${active ? "" : "opacity-90"}`}
          style={{ fontSize: size * 0.34 }}>
          {isBot ? "🤖" : initials(name)}
        </div>
        {active && (
          <svg className="absolute inset-0 -rotate-90" width={size} height={size} aria-hidden>
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(0,0,0,.25)" strokeWidth={4} />
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={ringColor} strokeWidth={4} strokeLinecap="round"
              strokeDasharray={circ} strokeDashoffset={circ * (1 - frac)} style={{ transition: "stroke-dashoffset 250ms linear" }} />
          </svg>
        )}
        {relation !== "me" && (
          <div className="absolute -right-3 -bottom-1 flex">
            <PlayingCard card={null} width={16} className="!border-[1.5px] rotate-[-8deg]" label={`${count} cards`} />
            <span className="ml-0.5 self-end rounded-full bg-black/60 px-1.5 text-[11px] font-bold text-white">{count}</span>
          </div>
        )}
      </div>
      <div className={`flex flex-col gap-0.5 ${row ? "items-start" : "items-center"}`}>
      <div className={`max-w-[7.5rem] truncate rounded-full px-2 py-0.5 text-xs font-bold ${active ? "bg-gold-400 text-ink" : "bg-black/35 text-white"}`}>
        {displayName}
      </div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-white/70">
        {view.away[seat] ? "Away · auto" : relation === "partner" ? "Partner" : relation === "me" ? "You" : isBot ? "Bot" : "Opponent"}
        {active && ` · ${Math.ceil(left / 1000)}s`}
      </div>
      </div>
    </div>
  );
}
