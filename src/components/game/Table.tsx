"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { sortHand, type Card } from "@/lib/game/cards";
import { findDigu } from "@/lib/game/melds";
import type { LastEvent, PublicView, RoundResult } from "@/lib/game/engine";
import { PlayingCard } from "./PlayingCard";

export interface SeatInfo {
  seat: number;
  playerId: string | null;
  name: string;
  isBot: boolean;
  joined: boolean;
}
export interface ChatMessage {
  id: number;
  player_id: string;
  body: string;
  created_at: string;
}
export interface TableSnapshot {
  status: "waiting" | "playing" | "finished" | "abandoned";
  view: PublicView | null;
  seats: SeatInfo[];
  hand: Card[];
  messages: ChatMessage[];
}

const QUICK = ["👏", "😂", "🔥", "😬", "Nice one!", "GG", "Hurry up 😅"];
const SUITS: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const cardText = (c: Card) => `${c[0] === "T" ? "10" : c[0]}${SUITS[c[1]]}`;

export function Table(props: {
  gameId: string;
  meId: string;
  kind: "fixture" | "casual";
  title: string;
  joinCode: string | null;
  isHost: boolean;
  initial: TableSnapshot;
  serverNow: number;
}) {
  const { gameId, meId } = props;
  const [snap, setSnap] = useState(props.initial);
  const [selected, setSelected] = useState<Card | null>(null);
  const [sortBy, setSortBy] = useState<"suit" | "rank">("suit");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const offset = useRef(props.serverNow - Date.now()); // server clock − device clock
  const seenMessages = useRef(props.initial.messages.length);

  const mySeat = snap.seats.find((s) => s.playerId === meId)?.seat ?? null;
  const view = snap.view;
  const myTurn = view != null && mySeat !== null && view.turnSeat === mySeat && (view.phase === "draw" || view.phase === "discard");
  const serverNow = now + offset.current;

  // ── Data refresh (realtime pushes trigger a refetch; RLS limits what comes back) ──
  const refetch = useCallback(async () => {
    const db = supabaseBrowser();
    const [g, seats, hands, msgs] = await Promise.all([
      db.from("games").select("status, public_state").eq("id", gameId).single(),
      db.from("game_seats").select("seat, player_id, is_bot, bot_name, joined_at, player:profiles(display_name)").eq("game_id", gameId).order("seat"),
      db.from("game_hands").select("seat, cards").eq("game_id", gameId),
      db.from("game_messages").select("id, player_id, body, created_at").eq("game_id", gameId).order("id", { ascending: false }).limit(40),
    ]);
    if (!g.data) return;
    setSnap({
      status: g.data.status,
      view: g.data.public_state as PublicView | null,
      seats: ((seats.data ?? []) as unknown as {
        seat: number; player_id: string | null; is_bot: boolean; bot_name: string | null; joined_at: string | null;
        player: { display_name: string } | null;
      }[]).map((s) => ({
        seat: s.seat,
        playerId: s.player_id,
        name: s.is_bot ? `${s.bot_name ?? "Bot"} (bot)` : s.player?.display_name ?? "Empty seat",
        isBot: s.is_bot,
        joined: !!s.joined_at,
      })),
      hand: ((hands.data ?? [])[0]?.cards as Card[] | undefined) ?? [],
      messages: [...(msgs.data ?? [])].reverse() as ChatMessage[],
    });
  }, [gameId]);

  useEffect(() => {
    const db = supabaseBrowser();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(refetch, 120);
    };
    const channel = db
      .channel(`game:${gameId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "games", filter: `id=eq.${gameId}` }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_seats", filter: `game_id=eq.${gameId}` }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_hands", filter: `game_id=eq.${gameId}` }, soon)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "game_messages", filter: `game_id=eq.${gameId}` }, soon)
      .subscribe();
    // Safety net for flaky connections: refetch when the tab comes back and every 20s.
    const onVisible = () => document.visibilityState === "visible" && refetch();
    document.addEventListener("visibilitychange", onVisible);
    const poll = setInterval(refetch, 20_000);
    return () => {
      db.removeChannel(channel);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(poll);
      if (timer) clearTimeout(timer);
    };
  }, [gameId, refetch]);

  // Clock for the turn timer.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  // Unread chat badge.
  useEffect(() => {
    const n = snap.messages.length;
    if (!chatOpen && n > seenMessages.current) setUnread((u) => u + (n - seenMessages.current));
    seenMessages.current = n;
  }, [snap.messages.length, chatOpen]);

  const call = useCallback(
    async (payload: object) => {
      const res = await fetch(`/api/games/${gameId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (typeof json.serverNow === "number") offset.current = json.serverNow - Date.now();
      if (!res.ok && res.status !== 409) throw new Error(json.error ?? "Something went wrong.");
      await refetch();
      return json;
    },
    [gameId, refetch],
  );

  // ── Deadlines: whoever is at the table nudges the server when a deadline passes ──
  const deadline = view?.deadline ?? 0;
  const seq = view?.seq ?? 0;
  useEffect(() => {
    if (snap.status !== "playing" || !deadline) return;
    const jitter = 250 + Math.random() * 700;
    const wait = Math.max(0, deadline - (Date.now() + offset.current)) + jitter;
    const t = setTimeout(() => call({ type: "tick" }).catch(() => {}), wait);
    // If nobody else advanced it, try again a few seconds later.
    const retry = setInterval(() => {
      if (Date.now() + offset.current > deadline + 3000) call({ type: "tick" }).catch(() => {});
    }, 4000);
    return () => {
      clearTimeout(t);
      clearInterval(retry);
    };
  }, [deadline, seq, snap.status, call]);

  // Drop a selection that's no longer in hand.
  useEffect(() => {
    if (selected && !snap.hand.includes(selected)) setSelected(null);
  }, [snap.hand, selected]);

  const act = async (payload: object) => {
    setBusy(true);
    setError("");
    try {
      await call(payload);
      if ("card" in payload) setSelected(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const hand = useMemo(() => sortHand(snap.hand, sortBy), [snap.hand, sortBy]);
  const canDigu = myTurn && view?.phase === "discard" && !!selected && !!findDigu(snap.hand.filter((c) => c !== selected));
  const myTeam = mySeat === null ? 0 : mySeat % 2;
  const nameOf = (seat: number) => snap.seats.find((s) => s.seat === seat)?.name ?? `Seat ${seat + 1}`;
  const rel = (offsetSeat: number) => ((mySeat ?? 0) + offsetSeat) % 4; // 0 me, 1 left, 2 partner, 3 right

  // ── Waiting room ──
  if (snap.status === "waiting" || !view) {
    const empty = snap.seats.filter((s) => !s.playerId && !s.isBot).length;
    return (
      <Shell title={props.title}>
        <div className="card p-5 space-y-4 text-ink">
          {props.kind === "casual" && props.joinCode && (
            <div className="text-center space-y-1">
              <p className="text-sm opacity-70">Table code</p>
              <p className="font-mono text-4xl font-black tracking-[0.3em]">{props.joinCode}</p>
              <button className="btn-ghost" onClick={() => navigator.share?.({ text: `Join my Digu table: ${props.joinCode}` }) ?? navigator.clipboard?.writeText(props.joinCode!)}>
                Share code
              </button>
            </div>
          )}
          <ul className="space-y-2">
            {snap.seats.map((s) => (
              <li key={s.seat} className="flex items-center justify-between rounded-xl bg-sand-50 px-3 py-2">
                <span className="font-semibold">{s.playerId || s.isBot ? s.name : "Open seat"}</span>
                <span className="text-xs opacity-70">
                  Team {s.seat % 2 === 0 ? "A" : "B"} · {s.joined || s.isBot ? "Ready" : s.playerId ? "Not here yet" : "—"}
                </span>
              </li>
            ))}
          </ul>
          {props.kind === "fixture" ? (
            <p className="text-sm text-center opacity-70">The cards are dealt as soon as all four players are here.</p>
          ) : props.isHost ? (
            <div className="space-y-2">
              <button className="btn-coral w-full" disabled={busy} onClick={() => act({ type: "start" })}>
                {empty ? `Start — ${empty} bot${empty > 1 ? "s" : ""} will join` : "Start game"}
              </button>
              <button className="btn-ghost w-full" disabled={busy} onClick={() => act({ type: "cancel" })}>Close table</button>
            </div>
          ) : (
            <p className="text-sm text-center opacity-70">Waiting for the host to start.</p>
          )}
          {error && <p className="text-sm text-coral-600 text-center">{error}</p>}
        </div>
      </Shell>
    );
  }

  if (snap.status === "abandoned") {
    return (
      <Shell title={props.title}>
        <div className="card p-5 text-center text-ink space-y-3">
          <p>This table was closed.</p>
          <Link href="/play" className="btn-primary">Back to tables</Link>
        </div>
      </Shell>
    );
  }

  const lastResult = view.results.at(-1);
  const showSummary = (view.phase === "round_over" || view.phase === "finished") && lastResult;
  const remaining = Math.max(0, Math.ceil((view.deadline - serverNow) / 1000));

  return (
    <Shell
      title={props.title}
      right={
        <button className="relative btn-ghost min-h-9 px-3" onClick={() => { setChatOpen(true); setUnread(0); }}>
          Chat{unread > 0 && <span className="absolute -right-1 -top-1 pill bg-coral-500 text-white">{unread}</span>}
        </button>
      }
    >
      {/* Score strip */}
      <div className="grid grid-cols-3 items-center rounded-2xl bg-lagoon-900/60 px-3 py-2 text-center">
        <div><div className="text-[10px] uppercase tracking-widest opacity-70">{mySeat === null ? "Team A" : "Us"}</div><div className="text-2xl font-black tabular-nums">{view.totals[myTeam]}</div></div>
        <div className="text-xs opacity-80">Round {view.round}/{view.roundsTotal}<br />Stock {view.stockCount}</div>
        <div><div className="text-[10px] uppercase tracking-widest opacity-70">{mySeat === null ? "Team B" : "Them"}</div><div className="text-2xl font-black tabular-nums">{view.totals[1 - myTeam]}</div></div>
      </div>

      {/* Table */}
      <div className="relative mt-3 rounded-[2rem] bg-lagoon-700 ring-4 ring-lagoon-900/60 p-3 min-h-[19rem]">
        <SeatBadge pos="top" seat={rel(2)} name={nameOf(rel(2))} view={view} serverNow={serverNow} partner />
        <SeatBadge pos="left" seat={rel(1)} name={nameOf(rel(1))} view={view} serverNow={serverNow} />
        <SeatBadge pos="right" seat={rel(3)} name={nameOf(rel(3))} view={view} serverNow={serverNow} />

        <div className="absolute inset-0 flex items-center justify-center gap-5">
          <div className="text-center">
            <PlayingCard
              card={null}
              size="lg"
              label={`Draw from stock (${view.stockCount} left)`}
              onClick={myTurn && view.phase === "draw" && !busy ? () => act({ type: "draw", from: "stock" }) : undefined}
            />
            <div className="mt-1 text-[11px] opacity-80">Stock</div>
          </div>
          <div className="text-center">
            {view.discardTop ? (
              <PlayingCard
                card={view.discardTop}
                size="lg"
                label={`Take ${cardText(view.discardTop)} from the discard pile`}
                onClick={myTurn && view.phase === "draw" && !busy ? () => act({ type: "draw", from: "discard" }) : undefined}
              />
            ) : (
              <div className="w-16 h-[5.5rem] rounded-lg border-2 border-dashed border-white/40" />
            )}
            <div className="mt-1 text-[11px] opacity-80">Discard</div>
          </div>
        </div>

        <p className="absolute bottom-2 inset-x-0 text-center text-xs opacity-90 px-6">{describe(view.last, nameOf, mySeat)}</p>
      </div>

      {/* My turn bar */}
      <div className="mt-3 min-h-14">
        {mySeat === null ? (
          <p className="text-center text-sm opacity-80">You&apos;re watching this table.</p>
        ) : myTurn ? (
          <div className="space-y-2">
            <TurnTimer deadline={view.deadline} serverNow={serverNow} />
            <p className="text-center font-semibold">
              {view.phase === "draw" ? "Your turn — tap the stock or the discard" : selected ? `Throw ${cardText(selected)}?` : "Pick a card to throw"}
            </p>
            {view.phase === "discard" && (
              <div className="grid grid-cols-2 gap-2">
                <button className="btn bg-sand-50 text-lagoon-900" disabled={!selected || busy} onClick={() => act({ type: "discard", card: selected })}>Discard</button>
                <button className={`btn ${canDigu ? "bg-coral-500 text-white animate-pulse" : "bg-white/20 text-white/60"}`} disabled={!canDigu || busy} onClick={() => act({ type: "digu", card: selected })}>
                  Call DIGU!
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className="text-center text-sm opacity-80">
            {view.phase === "draw" || view.phase === "discard" ? `${nameOf(view.turnSeat)} is playing… ${remaining}s` : ""}
          </p>
        )}
        {error && <p className="mt-1 text-center text-sm font-semibold text-coral-500">{error}</p>}
      </div>

      {/* My hand */}
      {mySeat !== null && (
        <div className="mt-2">
          <div className="flex items-center justify-between text-xs opacity-80 mb-1">
            <span>Your hand · {hand.length}</span>
            <button className="underline" onClick={() => setSortBy(sortBy === "suit" ? "rank" : "suit")}>Sort by {sortBy === "suit" ? "rank" : "suit"}</button>
          </div>
          <div className="flex flex-wrap justify-center gap-1.5 pt-3">
            {hand.map((c) => (
              <PlayingCard
                key={c}
                card={c}
                selected={selected === c}
                dim={myTurn && view.phase === "discard" && c === view.takenFromDiscard}
                onClick={myTurn && view.phase === "discard" && c !== view.takenFromDiscard ? () => setSelected(selected === c ? null : c) : undefined}
              />
            ))}
          </div>
        </div>
      )}

      {showSummary && (
        <RoundSummary
          result={lastResult}
          view={view}
          nameOf={nameOf}
          myTeam={myTeam}
          finished={view.phase === "finished"}
          seconds={remaining}
          kind={props.kind}
        />
      )}

      {chatOpen && (
        <Chat
          messages={snap.messages}
          seats={snap.seats}
          meId={meId}
          gameId={gameId}
          canSend={mySeat !== null}
          onClose={() => setChatOpen(false)}
          onSent={refetch}
        />
      )}
    </Shell>
  );
}

function Shell({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-lagoon-950 text-sand-50">
      <header className="mx-auto max-w-xl flex items-center justify-between gap-2 px-4 py-3">
        <Link href="/play" className="text-sm opacity-80">← Tables</Link>
        <span className="truncate text-sm font-semibold">{title}</span>
        <span>{right}</span>
      </header>
      <main className="mx-auto max-w-xl px-3 pb-8">{children}</main>
    </div>
  );
}

function SeatBadge({ pos, seat, name, view, serverNow, partner }: {
  pos: "top" | "left" | "right"; seat: number; name: string; view: PublicView; serverNow: number; partner?: boolean;
}) {
  const active = view.turnSeat === seat && (view.phase === "draw" || view.phase === "discard");
  const place = pos === "top" ? "top-2 left-1/2 -translate-x-1/2" : pos === "left" ? "left-2 top-1/2 -translate-y-1/2" : "right-2 top-1/2 -translate-y-1/2";
  const secs = Math.max(0, Math.ceil((view.deadline - serverNow) / 1000));
  return (
    <div className={`absolute ${place} max-w-[30%] text-center`}>
      <div className={`rounded-xl px-2 py-1 text-xs font-semibold ${active ? "bg-coral-500 text-white" : "bg-lagoon-900/70"}`}>
        <div className="truncate">{name}</div>
        <div className="font-normal opacity-80">
          {partner ? "Partner · " : ""}{view.handCounts[seat]} cards{active ? ` · ${secs}s` : ""}
        </div>
        {view.away[seat] && <div className="text-[10px] uppercase tracking-wide">Away – auto-playing</div>}
      </div>
    </div>
  );
}

function TurnTimer({ deadline, serverNow }: { deadline: number; serverNow: number }) {
  const total = 45_000;
  const left = Math.max(0, deadline - serverNow);
  const pct = Math.min(100, (left / total) * 100);
  return (
    <div className="h-2 rounded-full bg-white/15 overflow-hidden" role="timer" aria-label={`${Math.ceil(left / 1000)} seconds left`}>
      <div className={`h-full transition-[width] duration-200 ${pct < 25 ? "bg-coral-500" : "bg-sand-100"}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function describe(last: LastEvent | null, nameOf: (s: number) => string, mySeat: number | null) {
  if (!last) return "";
  const who = (s: number) => (s === mySeat ? "You" : nameOf(s));
  switch (last.type) {
    case "deal": return `New deal — ${who(last.seat)} ${last.seat === mySeat ? "start" : "starts"} with 11 cards`;
    case "draw": return `${who(last.seat)} ${last.auto ? "ran out of time and " : ""}drew from the ${last.from === "discard" ? `discard (${cardText(last.card!)})` : "stock"}`;
    case "discard": return `${who(last.seat)} ${last.auto ? "(auto) " : ""}threw ${cardText(last.card)}`;
    case "digu": return `${who(last.seat)} called DIGU!`;
    case "dead_round": return "The stock ran out — no score this round";
  }
}

function RoundSummary({ result, view, nameOf, myTeam, finished, seconds, kind }: {
  result: RoundResult; view: PublicView; nameOf: (s: number) => string; myTeam: number; finished: boolean; seconds: number; kind: string;
}) {
  const won = view.totals[myTeam] > view.totals[1 - myTeam];
  const drew = view.totals[0] === view.totals[1];
  return (
    <div className="fixed inset-0 z-20 grid place-items-end sm:place-items-center bg-black/50 p-3">
      <div className="card w-full max-w-lg p-4 text-ink space-y-3 max-h-[85dvh] overflow-y-auto">
        <div className="text-center">
          <p className="text-xs uppercase tracking-widest opacity-60">Round {result.round} of {view.roundsTotal}</p>
          <h2 className="text-2xl font-black">
            {result.winnerSeat === null ? "Dead round" : `${nameOf(result.winnerSeat)} called DIGU!`}
          </h2>
        </div>
        <ul className="space-y-2">
          {result.seats.map((s) => (
            <li key={s.seat} className="rounded-xl bg-sand-50 p-2">
              <div className="flex items-center justify-between text-sm font-semibold">
                <span>{nameOf(s.seat)} <span className="opacity-50 font-normal">· Team {s.seat % 2 === 0 ? "A" : "B"}</span></span>
                <span className={`tabular-nums ${s.points > 0 ? "text-lagoon-700" : s.points < 0 ? "text-coral-600" : ""}`}>{s.points > 0 ? `+${s.points}` : s.points}</span>
              </div>
              <div className="mt-1 flex flex-wrap gap-2">
                {s.melds.map((m, i) => (
                  <span key={i} className="flex gap-0.5 rounded-md bg-lagoon-100 p-0.5">
                    {m.map((c) => <PlayingCard key={c} card={c} size="sm" />)}
                  </span>
                ))}
                {s.deadwood.length > 0 && (
                  <span className="flex gap-0.5 rounded-md bg-coral-500/15 p-0.5">
                    {s.deadwood.map((c) => <PlayingCard key={c} card={c} size="sm" />)}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-2 text-center">
          {[0, 1].map((t) => (
            <div key={t} className="rounded-xl bg-lagoon-900 text-sand-50 p-2">
              <div className="text-xs opacity-70">{t === myTeam ? "Us" : "Them"} · this round {result.teamPoints[t] > 0 ? "+" : ""}{result.teamPoints[t]}</div>
              <div className="text-2xl font-black tabular-nums">{view.totals[t]}</div>
            </div>
          ))}
        </div>
        {finished ? (
          <div className="text-center space-y-2">
            <p className="text-lg font-black">{drew ? "It's a draw!" : won ? "You win the match! 🎉" : "Match lost — well played"}</p>
            {kind === "fixture" && <p className="text-sm opacity-70">The result has gone into the league table.</p>}
            <Link href="/play" className="btn-primary">Back to tables</Link>
          </div>
        ) : (
          <p className="text-center text-sm opacity-70">Next deal in {seconds}s…</p>
        )}
      </div>
    </div>
  );
}

function Chat({ messages, seats, meId, gameId, canSend, onClose, onSent }: {
  messages: ChatMessage[]; seats: SeatInfo[]; meId: string; gameId: string; canSend: boolean; onClose: () => void; onSent: () => void;
}) {
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const nameOf = (id: string) => (id === meId ? "You" : seats.find((s) => s.playerId === id)?.name ?? "Player");
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);

  const send = async (body: string) => {
    const trimmed = body.trim().slice(0, 200);
    if (!trimmed) return;
    setErr("");
    const { error } = await supabaseBrowser().from("game_messages").insert({ game_id: gameId, player_id: meId, body: trimmed });
    if (error) setErr("Couldn't send that.");
    else {
      setText("");
      onSent();
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-end bg-black/40" onClick={onClose}>
      <div className="w-full max-w-xl mx-auto rounded-t-3xl bg-white text-ink p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-bold">Table chat</h2>
          <button className="btn-ghost min-h-9 px-3" onClick={onClose}>Close</button>
        </div>
        <div ref={listRef} className="h-64 overflow-y-auto space-y-2">
          {messages.length === 0 && <p className="text-sm opacity-60">No messages yet.</p>}
          {messages.map((m) => (
            <div key={m.id} className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.player_id === meId ? "ml-auto bg-lagoon-800 text-white" : "bg-sand-100"}`}>
              <div className="text-[10px] opacity-70">{nameOf(m.player_id)}</div>
              {m.body}
            </div>
          ))}
        </div>
        {canSend && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {QUICK.map((q) => <button key={q} className="btn-ghost min-h-9 px-3" onClick={() => send(q)}>{q}</button>)}
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
              <input className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Message" />
              <button className="btn-primary" disabled={!text.trim()}>Send</button>
            </form>
            {err && <p className="text-sm text-coral-600">{err}</p>}
          </>
        )}
      </div>
    </div>
  );
}
