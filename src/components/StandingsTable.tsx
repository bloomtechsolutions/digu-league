import type { StandingRow } from "@/lib/league/standings";

const formColor = { W: "bg-lagoon-500", D: "bg-sand-200 text-ink", L: "bg-coral-500" } as const;

export function StandingsTable({
  rows,
  highlightPairId,
  large = false,
}: {
  rows: StandingRow[];
  highlightPairId?: string;
  large?: boolean;
}) {
  if (rows.length === 0) return <p className="p-4 text-sm opacity-70">No pairs yet.</p>;
  const cell = large ? "px-3 py-3" : "px-2 py-2";
  return (
    <div className="overflow-x-auto">
      <table className={`w-full ${large ? "text-xl" : "text-sm"}`}>
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide opacity-60">
            <th className={cell}>#</th>
            <th className={cell}>Pair</th>
            <th className={`${cell} text-center`}>P</th>
            <th className={`${cell} text-center`}>W</th>
            <th className={`${cell} text-center`}>D</th>
            <th className={`${cell} text-center`}>L</th>
            <th className={`${cell} text-right`} title="Total game points (tiebreaker)">GP</th>
            <th className={`${cell} text-right hidden sm:table-cell`}>Form</th>
            <th className={`${cell} text-right`}>Pts</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.pairId}
              className={`border-t border-current/10 ${r.pairId === highlightPairId ? "bg-lagoon-100/60" : ""}`}
            >
              <td className={`${cell} font-bold tabular-nums`}>{r.position}</td>
              <td className={cell}>
                <div className="font-semibold">{r.name}</div>
                <div className={`opacity-60 ${large ? "text-sm" : "text-xs"}`}>{r.members.join(" & ")}</div>
              </td>
              <td className={`${cell} text-center tabular-nums`}>{r.played}</td>
              <td className={`${cell} text-center tabular-nums`}>{r.won}</td>
              <td className={`${cell} text-center tabular-nums`}>{r.drawn}</td>
              <td className={`${cell} text-center tabular-nums`}>{r.lost}</td>
              <td className={`${cell} text-right tabular-nums`}>{r.gamePointsFor}</td>
              <td className={`${cell} text-right hidden sm:table-cell`}>
                <span className="inline-flex gap-1">
                  {r.form.map((f, i) => (
                    <span key={i} className={`pill ${formColor[f]} text-white`}>{f}</span>
                  ))}
                </span>
              </td>
              <td className={`${cell} text-right font-black tabular-nums`}>{r.leaguePoints}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
