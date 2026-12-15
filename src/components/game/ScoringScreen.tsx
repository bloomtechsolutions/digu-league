"use client";
import { useMemo, useState } from "react";
import type { Card } from "@/lib/game/cards";
import type { PublicView } from "@/lib/game/engine";
import { scoreHand } from "@/lib/game/scoring";
import { orderMeld } from "@/lib/game/arrange";
import { sortHand } from "@/lib/game/cards";
import { PlayingCard, rankText } from "./PlayingCard";

const SUITS: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const ct = (c: Card) => `${rankText(c[0])}${SUITS[c[1]]}`;
const sameCards = (a: Card[], b: Card[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

/**
 * After Digu: every hand is shown, partners can trade cards one-for-one to
 * raise their score, and the next round deals when all four tap Ready.
 */
export function ScoringScreen({
  view,
  mySeat,
  nameOf,
  busy,
  error,
  act,
}: {
  view: PublicView;
  mySeat: number | null;
  nameOf: (seat: number) => string;
  busy: boolean;
  error: string;
  act: (payload: object) => void;
}) {
  const sc = view.scoring!;
  const myTeam = mySeat === null ? 0 : mySeat % 2;
  const partner = mySeat === null ? null : (mySeat + 2) % 4;
  const [mine, setMine] = useState<Card | null>(null);
  const [theirs, setTheirs] = useState<Card | null>(null);

  const teamSeats = (t: number) => [t, t + 2];
  const sug = sc.suggestions[myTeam];
  const [ta, tb] = teamSeats(myTeam);
  const usingSuggestion = sameCards(sc.hands[ta], sug.hands[0]) && sameCards(sc.hands[tb], sug.hands[1]);
  const changed = !sameCards(sc.hands[ta], sc.original[ta]);
  const waitingFor = sc.ready.map((r, i) => (r ? null : nameOf(i))).filter(Boolean) as string[];

  const swap = () => {
    if (!mine || !theirs) return;
    act({ type: "swap", give: mine, take: theirs });
    setMine(null);
    setTheirs(null);
  };

  // Preview of the team score if the picked swap were made.
  const preview = useMemo(() => {
    if (!mine || !theirs || mySeat === null || partner === null) return null;
    const a = sc.hands[mySeat].map((c) => (c === mine ? theirs : c));
    const b = sc.hands[partner].map((c) => (c === theirs ? mine : c));
    const callerA = mySeat === sc.winnerSeat;
    const callerB = partner === sc.winnerSeat;
    return scoreHand(a, callerA).points + scoreHand(b, callerB).points;
  }, [mine, theirs, mySeat, partner, sc]);

  const PlayerRow = ({ seat, interactive }: { seat: number; interactive: boolean }) => {
    const hand = sc.hands[seat];
    const r = scoreHand(hand, seat === sc.winnerSeat);
    const isMe = seat === mySeat;
    const pick = isMe ? mine : theirs;
    const setPick = isMe ? setMine : setTheirs;
    const ordered = [...r.melds.flatMap(orderMeld), ...sortHand(r.deadwood, "suit")];
    const meldSet = new Set(r.melds.flat());
    return (
      <div className="rounded-2xl bg-black/25 p-2">
        <div className="mb-1 flex items-center justify-between gap-2 text-sm">
          <span className="truncate font-bold">
            {isMe ? "You" : nameOf(seat)}
            {seat === sc.winnerSeat && <span className="ml-1 rounded bg-gold-400 px-1 text-[10px] font-black text-ink">DIGU +100</span>}
            {r.melds.length === 0 && seat !== sc.winnerSeat && <span className="ml-1 rounded bg-[#d0141e] px-1 text-[10px] font-black">NO MELD</span>}
          </span>
          <span className="flex items-center gap-2">
            <span className={`game-font tabular-nums ${r.points < 0 ? "text-[#ff8a80]" : "text-[#7dff8a]"}`}>{r.points > 0 ? `+${r.points}` : r.points}</span>
            <span className={`rounded-full px-2 text-[10px] font-black ${sc.ready[seat] ? "bg-[#46e85a] text-ink" : "bg-white/15"}`}>{sc.ready[seat] ? "READY" : "…"}</span>
          </span>
        </div>
        <div className="flex flex-wrap gap-1">
          {ordered.map((c) => {
            const inMeld = meldSet.has(c);
            const selectable = interactive && !busy;
            return (
              <button
                key={c}
                type="button"
                disabled={!selectable}
                onClick={() => setPick(pick === c ? null : c)}
                className={`rounded-md transition ${pick === c ? "-translate-y-1.5 ring-[3px] ring-gold-400" : inMeld ? "ring-2 ring-[#46e85a]/70" : ""}`}
                aria-pressed={pick === c}
                aria-label={`${ct(c)}${inMeld ? ", in a meld" : ", loose"}`}
              >
                <PlayingCard card={c} width={30} dim={!inMeld && seat !== sc.winnerSeat} />
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="bg-casino fixed inset-0 z-30 overflow-y-auto p-2 text-white" style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}>
      <div className="mx-auto max-w-5xl space-y-2">
        <header className="tip-banner flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-widest opacity-80">Round {view.round} of {view.roundsTotal} · scoring</div>
            <div className="game-font text-xl">{nameOf(sc.winnerSeat)} called DIGU!</div>
          </div>
          <div className="flex gap-2 text-center">
            {[myTeam, 1 - myTeam].map((t) => (
              <div key={t} className={`rounded-xl px-3 py-1 ${t === myTeam ? "bg-lagoon-700" : "bg-coral-600"}`}>
                <div className="text-[10px] font-bold opacity-90">{mySeat === null ? (t === 0 ? "Team A" : "Team B") : t === myTeam ? "Us" : "Them"} · this round</div>
                <div className="game-font text-xl tabular-nums">{sc.teamPoints[t] > 0 ? "+" : ""}{sc.teamPoints[t]}</div>
              </div>
            ))}
          </div>
        </header>

        <div className="grid gap-2 md:grid-cols-2">
          {/* My team: swapping */}
          <section className="space-y-2 rounded-3xl border-2 border-gold-400/70 bg-gradient-to-b from-[#6e2149] to-[#3a0f27] p-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="game-font">{mySeat === null ? "Team A" : "Your pair"}</h2>
              {mySeat !== null && <span className="text-[11px] opacity-80">Tap one of your cards + one of your partner&apos;s to swap</span>}
            </div>
            {teamSeats(myTeam).map((seat) => (
              <PlayerRow key={seat} seat={seat} interactive={mySeat !== null && (seat === mySeat || seat === partner)} />
            ))}

            {mySeat !== null && (
              <div className="space-y-2 px-1">
                {mine && theirs && (
                  <div className="flex items-center justify-between gap-2 rounded-2xl bg-black/30 p-2">
                    <span className="text-sm">Swap your <b>{ct(mine)}</b> for <b>{ct(theirs)}</b>{preview !== null && <> → pair <b>{preview > 0 ? "+" : ""}{preview}</b></>}</span>
                    <button className="btn-game btn-game-blue h-10 min-h-0 px-3 text-xs" disabled={busy} onClick={swap}>Swap</button>
                  </div>
                )}
                {sug.gain > 0 && !usingSuggestion && (
                  <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#46e85a]/20 p-2 ring-1 ring-[#46e85a]/60">
                    <span className="text-sm">
                      💡 Best swaps: {sug.swaps.map((s) => `${ct(s.a)}↔${ct(s.b)}`).join(", ")} → pair <b>{sug.points > 0 ? "+" : ""}{sug.points}</b>
                    </span>
                    <button className="btn-game btn-game-green h-10 min-h-0 shrink-0 px-3 text-xs" disabled={busy} onClick={() => act({ type: "accept" })}>Use it</button>
                  </div>
                )}
                {sug.gain <= 0 && <p className="text-xs opacity-75">No swap can raise your pair&apos;s score this round.</p>}
                <div className="flex flex-wrap items-center gap-2">
                  {changed && <button className="btn-game btn-game-plum h-10 min-h-0 px-3 text-xs" disabled={busy} onClick={() => act({ type: "reset" })}>Undo swaps</button>}
                  <button className="btn-game btn-game-gold ml-auto h-11 min-h-0 px-6" disabled={busy || sc.ready[mySeat]} onClick={() => act({ type: "ready" })}>
                    {sc.ready[mySeat] ? "✓ Ready" : "Ready"}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Other team: watch only */}
          <section className="space-y-2 rounded-3xl bg-black/25 p-2">
            <h2 className="game-font px-1">{mySeat === null ? "Team B" : "Them"}</h2>
            {teamSeats(1 - myTeam).map((seat) => <PlayerRow key={seat} seat={seat} interactive={false} />)}
          </section>
        </div>

        <p className="text-center text-sm opacity-85" role="status">
          {error ? <span className="rounded-full bg-[#d0141e] px-3 py-1 font-bold">{error}</span>
            : waitingFor.length ? `Next deal when everyone is ready — waiting for ${waitingFor.join(", ")}` : "Dealing…"}
        </p>
      </div>
    </div>
  );
}
