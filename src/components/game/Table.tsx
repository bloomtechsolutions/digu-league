"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { Card } from "@/lib/game/cards";
import { autoArrange, currentScore, diguDiscard, groupByOrder, mergeOrder } from "@/lib/game/arrange";
import type { LastEvent, PublicView, RoundResult } from "@/lib/game/engine";
import { PlayingCard, rankText } from "./PlayingCard";
import { Hand } from "./Hand";
import { Seat } from "./Seat";
import { ScoringScreen } from "./ScoringScreen";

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
const cardText = (c: Card) => `${rankText(c[0])}${SUITS[c[1]]}`;

function loadOrder(gameId: string): Card[] {
  try {
    return JSON.parse(localStorage.getItem(`digu-order-${gameId}`) ?? "[]");
  } catch {
    return [];
  }
}
function saveOrder(gameId: string, order: Card[]) {
  try {
    localStorage.setItem(`digu-order-${gameId}`, JSON.stringify(order));
  } catch {
    /* storage unavailable — order just won't survive a reload */
  }
}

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
  const [order, setOrder] = useState<Card[]>(() => props.initial.hand);
  const [selected, setSelected] = useState<Card | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [newCards, setNewCards] = useState<Set<Card>>(new Set());
  const [overDiscard, setOverDiscard] = useState(false);
  const [log, setLog] = useState<{ seq: number; text: string }[]>([]);
  const [portraitOk, setPortraitOk] = useState(false);
  const [vh, setVh] = useState(390);
  useEffect(() => {
    const update = () => setVh(window.innerHeight);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  // Card sizes follow screen height so a landscape phone fits everything.
  const handCardW = Math.round(Math.min(118, Math.max(56, vh * 0.25)));
  const pileCardW = Math.round(Math.min(70, Math.max(40, vh * 0.135)));
  const offset = useRef(props.serverNow - Date.now()); // server clock − device clock
  const seenMessages = useRef(props.initial.messages.length);
  const discardRef = useRef<HTMLButtonElement>(null);
  const prevHand = useRef<Card[]>(props.initial.hand);

  const mySeat = snap.seats.find((s) => s.playerId === meId)?.seat ?? null;
  const view = snap.view;
  const myTurn = view != null && mySeat !== null && view.turnSeat === mySeat && (view.phase === "draw" || view.phase === "discard");
  const canDraw = myTurn && view?.phase === "draw";
  const canDiscard = myTurn && view?.phase === "discard";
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

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  // Keep my own card order; mark freshly drawn cards.
  useEffect(() => {
    const before = new Set(prevHand.current);
    const fresh = snap.hand.filter((c) => !before.has(c));
    prevHand.current = snap.hand;
    setOrder((o) => {
      const base = o.length ? o : loadOrder(gameId);
      const merged = mergeOrder(base, snap.hand);
      saveOrder(gameId, merged);
      return merged;
    });
    if (fresh.length && fresh.length < 5) {
      setNewCards(new Set(fresh));
      const t = setTimeout(() => setNewCards(new Set()), 3000);
      return () => clearTimeout(t);
    }
  }, [snap.hand, gameId]);

  const reorder = (next: Card[]) => {
    setOrder(next);
    saveOrder(gameId, next);
  };

  // Unread chat badge.
  useEffect(() => {
    const n = snap.messages.length;
    if (!chatOpen && n > seenMessages.current) setUnread((u) => u + (n - seenMessages.current));
    seenMessages.current = n;
  }, [snap.messages.length, chatOpen]);

  const nameOf = useCallback((seat: number) => snap.seats.find((s) => s.seat === seat)?.name.replace(/\s*\(bot\)/i, "") ?? `Seat ${seat + 1}`, [snap.seats]);

  // Running log of the last few moves.
  const lastSeq = view?.seq ?? 0;
  const lastText = view ? describe(view.last, nameOf, mySeat) : "";
  useEffect(() => {
    if (!lastText) return;
    setLog((l) => (l.at(-1)?.seq === lastSeq ? l : [...l, { seq: lastSeq, text: lastText }].slice(-4)));
  }, [lastSeq, lastText]);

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

  // Deadlines: whoever is at the table nudges the server when one passes.
  const deadline = view?.deadline ?? 0;
  useEffect(() => {
    if (snap.status !== "playing" || !deadline) return;
    const jitter = 250 + Math.random() * 700;
    const wait = Math.max(0, deadline - (Date.now() + offset.current)) + jitter;
    const t = setTimeout(() => call({ type: "tick" }).catch(() => {}), wait);
    const retry = setInterval(() => {
      if (Date.now() + offset.current > deadline + 3000) call({ type: "tick" }).catch(() => {});
    }, 4000);
    return () => {
      clearTimeout(t);
      clearInterval(retry);
    };
  }, [deadline, lastSeq, snap.status, call]);

  useEffect(() => {
    if (selected && (!snap.hand.includes(selected) || !canDiscard)) setSelected(null);
  }, [snap.hand, selected, canDiscard]);

  const act = async (payload: object) => {
    setBusy(true);
    setError("");
    try {
      await call(payload);
      if ("card" in payload) setSelected(null);
    } catch (e) {
      setError((e as Error).message);
      setTimeout(() => setError(""), 4000);
    } finally {
      setBusy(false);
    }
  };

  const throwCard = (card: Card) => act({ type: "discard", card });
  const diguCard = canDiscard ? diguDiscard(snap.hand, view?.takenFromDiscard ?? null) : null;
  const myTeam = mySeat === null ? 0 : mySeat % 2;
  const rel = (o: number) => ((mySeat ?? 0) + o) % 4; // 1 left, 2 partner, 3 right
  const seatInfo = (seat: number) => snap.seats.find((s) => s.seat === seat);

  const goFullscreen = async () => {
    try {
      await document.documentElement.requestFullscreen?.();
      await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape");
    } catch {
      /* not supported (e.g. iPhone) — the player can rotate by hand */
    }
  };

  const penaltyNow = useMemo(() => currentScore(snap.hand, selected), [snap.hand, selected]);

  const hint = useMemo(() => {
    if (!view || mySeat === null) return "";
    if (canDraw) return "Your turn! Take the face-up card or draw from the deck";
    if (canDiscard) {
      if (diguCard) return "You have DIGU! Tap the gold button";
      return selected ? `Throw ${cardText(selected)}? Tap the green button, or drag it up onto the table` : "Now throw a card: drag it up anywhere onto the table";
    }
    if (view.phase === "draw" || view.phase === "discard") return `${nameOf(view.turnSeat)} is playing…`;
    if (view.phase === "scoring") return "";
    return "";
  }, [view, mySeat, canDraw, canDiscard, diguCard, selected, nameOf]);

  // ── Waiting room ──
  if (snap.status === "waiting" || !view) {
    const empty = snap.seats.filter((s) => !s.playerId && !s.isBot).length;
    return (
      <Shell title={props.title}>
        <div className="mx-auto mt-4 w-full max-w-md rounded-3xl bg-white/95 p-5 text-ink shadow-2xl space-y-4">
          {props.kind === "casual" && props.joinCode && (
            <div className="text-center space-y-1">
              <p className="text-sm opacity-70">Table code — share it with friends</p>
              <p className="font-mono text-4xl font-black tracking-[0.3em]">{props.joinCode}</p>
              <button className="btn-ghost" onClick={() => navigator.share?.({ text: `Join my Digu table: ${props.joinCode}` }) ?? navigator.clipboard?.writeText(props.joinCode!)}>
                Share code
              </button>
            </div>
          )}
          <ul className="grid grid-cols-2 gap-2">
            {snap.seats.map((s) => (
              <li key={s.seat} className={`rounded-2xl px-3 py-2 ${s.seat % 2 === 0 ? "bg-lagoon-100" : "bg-coral-500/15"}`}>
                <div className="font-bold truncate">{s.playerId || s.isBot ? s.name : "Open seat"}</div>
                <div className="text-xs opacity-70">Team {s.seat % 2 === 0 ? "A" : "B"} · {s.joined || s.isBot ? "✓ Ready" : s.playerId ? "Not here yet" : "Waiting…"}</div>
              </li>
            ))}
          </ul>
          {props.kind === "fixture" ? (
            <p className="text-sm text-center opacity-70">Cards are dealt as soon as all four players are here.</p>
          ) : props.isHost ? (
            <div className="space-y-2">
              <button className="btn-coral w-full text-base" disabled={busy} onClick={() => act({ type: "start" })}>
                {empty ? `Start — ${empty} bot${empty > 1 ? "s" : ""} will fill in` : "Start game"}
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
        <div className="mx-auto mt-6 max-w-sm rounded-3xl bg-white p-5 text-center text-ink space-y-3">
          <p>This table was closed.</p>
          <Link href="/" className="btn-primary">Back home</Link>
        </div>
      </Shell>
    );
  }

  const lastResult = view.results.at(-1);
  const showSummary = (view.phase === "round_over" || view.phase === "finished") && lastResult;
  const remaining = Math.max(0, Math.ceil((view.deadline - serverNow) / 1000));
  const penalty = mySeat !== null ? penaltyNow : null;
  const myGroups = groupByOrder(order).filter((g) => g.kind);

  const seatEl = (o: number, relation: "partner" | "opponent") => {
    const s = rel(o);
    return <Seat seat={s} name={nameOf(s)} isBot={!!seatInfo(s)?.isBot} view={view} serverNow={serverNow} relation={relation} compact />;
  };

  return (
    <div className="bg-casino fixed inset-0 overflow-hidden text-white no-select"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)", paddingBottom: "env(safe-area-inset-bottom)" }}>

      {/* The table */}
      <div className="table-rail absolute left-[3%] right-[3%] top-[9%] bottom-[16%] p-[1.6%]">
        <div className="table-wood h-full w-full p-[1.4%]">
          <div className="table-felt relative h-full w-full">
            {/* Felt logo */}
            <div aria-hidden className="pointer-events-none absolute left-1/2 top-[34%] -translate-x-1/2 text-center text-white/15">
              <div className="text-3xl tracking-[0.3em]">♠ ♥ ♦ ♣</div>
              <div className="game-font text-4xl italic">Digu League</div>
            </div>

            {/* Score oval */}
            <div className="absolute left-[13%] top-[12%] w-[27%] max-w-[14rem] rounded-[50%] border-2 border-white/60 bg-black/25 px-4 py-2 text-center">
              <div className="flex items-baseline justify-center gap-1"><span className="text-[11px] italic opacity-80">{mySeat === null ? "Team A" : "us"}</span><span className="game-font text-2xl tabular-nums">{view.totals[myTeam]}</span></div>
              <div className="my-0.5 rounded-md border-2 border-gold-400 bg-black/60 py-0.5">
                <span className="game-font bg-gradient-to-b from-gold-300 to-gold-500 bg-clip-text text-base italic text-transparent">ROUND {view.round}/{view.roundsTotal}</span>
              </div>
              <div className="flex items-baseline justify-center gap-1"><span className="text-[11px] italic opacity-80">{mySeat === null ? "Team B" : "them"}</span><span className="game-font text-2xl tabular-nums">{view.totals[1 - myTeam]}</span></div>
            </div>

            {/* Piles */}
            <div className={`absolute right-[12%] top-[10%] flex items-center gap-4 rounded-[45%] px-5 py-3 transition ${canDraw ? "bg-[#46e85a]/35 shadow-[0_0_24px_#46e85a]" : ""}`}>
              <button
                ref={discardRef}
                type="button"
                disabled={busy || !(canDraw ? view.discardTop : canDiscard && selected)}
                onClick={() => (canDraw ? act({ type: "draw", from: "discard" }) : selected && throwCard(selected))}
                className={`relative rounded-xl transition disabled:cursor-default ${overDiscard ? "scale-110 outline-4 outline-[#46e85a]" : canDiscard ? "outline-2 outline-dashed outline-white/60 outline-offset-4" : ""}`}
                aria-label={canDraw ? `Take ${view.discardTop ? cardText(view.discardTop) : "nothing"} from the face-up pile` : "Face-up pile — throw a card here"}
              >
                {view.discardTop ? (
                  <PlayingCard card={view.discardTop} width={pileCardW} className="-rotate-3" />
                ) : (
                  <div className="grid place-items-center rounded-lg border-2 border-dashed border-white/40 text-[10px] opacity-70" style={{ width: pileCardW, height: pileCardW * 1.4 }}>Empty</div>
                )}
              </button>
              <button
                type="button"
                disabled={!canDraw || busy}
                onClick={() => act({ type: "draw", from: "stock" })}
                className="relative disabled:cursor-default"
                aria-label={`Draw from the deck, ${view.stockCount} cards left`}
              >
                <PlayingCard card={null} width={pileCardW} className="rotate-3 shadow-[3px_3px_0_#d8dce6,6px_6px_0_#b9bfcc,7px_8px_10px_rgba(0,0,0,.5)]" />
                <span className="game-font absolute inset-0 grid place-items-center text-3xl text-white [-webkit-text-stroke:1.5px_#1b1b1b]">{view.stockCount}</span>
              </button>
            </div>

            {/* Recent moves on the felt */}
            <div className="absolute bottom-[30%] left-1/2 w-[60%] -translate-x-1/2 text-center text-[11px] leading-tight text-white/75" aria-label="Recent moves">
              {log.slice(-2).map((l) => <div key={l.seq}>{l.text}</div>)}
            </div>
          </div>
        </div>
      </div>

      {/* Throw zone: lights up while a card is dragged up onto the table */}
      {canDiscard && overDiscard && (
        <div aria-hidden className="pointer-events-none absolute left-[5%] right-[5%] top-[11%] bottom-[44%] z-[8] grid place-items-center rounded-[45%] border-4 border-dashed border-[#46e85a] bg-[#46e85a]/20 shadow-[0_0_40px_#46e85a]">
          <span className="game-font rounded-full bg-black/50 px-5 py-2 text-xl">Release to throw</span>
        </div>
      )}

      {/* Players around the rail */}
      <div className="absolute left-1/2 top-[14%] z-[5] -translate-x-1/2">{seatEl(2, "partner")}</div>
      <div className="absolute left-[1.5%] top-[17%] z-[5]">{seatEl(1, "opponent")}</div>
      <div className="absolute right-[1.5%] top-[17%] z-[5]">{seatEl(3, "opponent")}</div>

      {/* Top-left: leave · top-right: chat & full screen */}
      <Link href="/" className="btn-game btn-game-plum absolute left-3 top-2 h-11 min-h-0 rounded-full px-3 text-xs" aria-label="Leave table">↩ Leave</Link>
      <div className="absolute right-3 top-2 flex gap-2">
        <button onClick={goFullscreen} className="btn-game btn-game-plum h-11 w-11 rounded-xl p-0 portrait:hidden" aria-label="Full screen">⤢</button>
        <button onClick={() => { setChatOpen(true); setUnread(0); }} className="btn-game btn-game-plum relative h-11 w-11 rounded-xl p-0" aria-label="Chat">
          💬{unread > 0 && <span className="absolute -right-2 -top-2 rounded-full bg-[#d0141e] px-1.5 text-[11px]">{unread}</span>}
        </button>
      </div>

      {/* Tip banner */}
      {hint && (myTurn || error) && (
        <div className="tip-banner absolute left-1/2 top-0 z-20 flex w-[min(92%,40rem)] -translate-x-1/2 items-center gap-3 rounded-b-2xl px-4 py-2" role="status">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-xl ring-gold" aria-hidden>🃏</div>
          <p className="flex-1 text-center text-sm font-bold leading-snug">{error || hint}</p>
          {myTurn && <span className="game-font text-lg tabular-nums">{remaining}s</span>}
        </div>
      )}
      {!myTurn && hint && view.phase !== "round_over" && view.phase !== "finished" && (
        <div className="absolute left-1/2 top-[24%] z-10 -translate-x-1/2 rounded-full bg-black/45 px-3 py-1 text-xs font-bold">{hint} {remaining}s</div>
      )}

      {/* My hand */}
      {mySeat !== null ? (
        <>
          <div className="absolute inset-x-[6%] bottom-[9%] z-10">
            <Hand
              order={order}
              onReorder={reorder}
              selected={selected}
              onSelect={setSelected}
              canDiscard={!!canDiscard && !busy}
              forbidden={view.takenFromDiscard}
              newCards={newCards}
              discardTarget={discardRef}
              onDiscardHover={setOverDiscard}
              onDropOnDiscard={throwCard}
              cardWidth={handCardW}
            />
          </div>

          {/* Bottom panel: melds · penalty · actions */}
          <div className="absolute inset-x-0 bottom-0 z-20 flex justify-center px-2 pb-1">
            <div className="flex w-[min(100%,46rem)] items-center gap-2 rounded-t-3xl border-2 border-b-0 border-gold-400/80 bg-gradient-to-b from-[#5b3f86] to-[#3a2560] px-3 py-1.5 shadow-[0_-4px_14px_rgba(0,0,0,.45)]">
              <button className="btn-game btn-game-blue h-10 min-h-0 px-3 text-xs" onClick={() => reorder(autoArrange(order))} aria-label="Arrange my cards into melds">✨ Arrange</button>
              <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden" aria-label="Your melds">
                {myGroups.length === 0 && <span className="text-[11px] opacity-75">Line cards up to make melds (A-2-3, 7-7-7…)</span>}
                {myGroups.map((g, i) => (
                  <span key={i} className="flex shrink-0 rounded-md bg-black/30 p-0.5">
                    {g.cards.map((c) => <PlayingCard key={c} card={c} width={18} className="-ml-1 first:ml-0" />)}
                  </span>
                ))}
              </div>
              {penalty !== null && (
                <div className="text-center leading-none" title="What your cards would score if someone else called Digu now">
                  <div className="text-[9px] font-black uppercase tracking-widest text-gold-300">Hand now</div>
                  <div className={`game-font text-xl tabular-nums ${penalty < 0 ? "text-[#ff8a80]" : "text-[#7dff8a]"}`}>{penalty > 0 ? `+${penalty}` : penalty}</div>
                </div>
              )}
              {diguCard ? (
                <button className="btn-game btn-game-gold h-10 min-h-0 animate-pulse px-4 text-base" disabled={busy}
                  onClick={() => act({ type: "digu", card: diguCard })} aria-label={`Call Digu by throwing ${cardText(diguCard)}`}>DIGU!</button>
              ) : canDiscard && selected ? (
                <button className="btn-game btn-game-green h-10 min-h-0 px-3 text-xs" disabled={busy} onClick={() => throwCard(selected)}>Throw {cardText(selected)}</button>
              ) : null}
            </div>
          </div>
        </>
      ) : (
        <p className="absolute inset-x-0 bottom-3 text-center text-sm opacity-80">You&apos;re watching this table.</p>
      )}

      {/* Phone held upright: suggest landscape */}
      {!portraitOk && (
        <div className="fixed inset-0 z-40 hidden flex-col items-center justify-center gap-4 bg-[#161b2c]/95 p-6 text-center portrait:max-md:flex">
          <div className="text-5xl" aria-hidden>📱↻</div>
          <p className="game-font text-2xl">Turn your phone sideways</p>
          <p className="text-sm opacity-80">The table is built for landscape.</p>
          <button className="btn-game btn-game-green" onClick={goFullscreen}>Full screen</button>
          <button className="text-sm underline opacity-80" onClick={() => setPortraitOk(true)}>Play upright anyway</button>
        </div>
      )}

      {view.phase === "scoring" && view.scoring && (
        <ScoringScreen view={view} mySeat={mySeat} nameOf={nameOf} busy={busy} error={error} act={act} />
      )}

      {showSummary && (
        <RoundSummary result={lastResult} view={view} nameOf={nameOf} myTeam={myTeam} finished={view.phase === "finished"} seconds={remaining} kind={props.kind} />
      )}

      {chatOpen && (
        <Chat messages={snap.messages} seats={snap.seats} meId={meId} gameId={gameId} canSend={mySeat !== null} onClose={() => setChatOpen(false)} onSent={refetch} />
      )}
    </div>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-casino min-h-dvh p-4 text-white">
      <header className="mx-auto flex max-w-md items-center justify-between gap-2">
        <Link href="/" className="grid h-10 w-10 place-items-center rounded-full bg-black/30" aria-label="Home">←</Link>
        <span className="truncate text-sm font-semibold">{title}</span>
        <span className="w-10" />
      </header>
      {children}
    </div>
  );
}

function describe(last: LastEvent | null, nameOf: (s: number) => string, mySeat: number | null) {
  if (!last) return "";
  const who = (s: number) => (s === mySeat ? "You" : nameOf(s));
  switch (last.type) {
    case "deal": return `New deal — ${who(last.seat)} ${last.seat === mySeat ? "start" : "starts"}`;
    case "draw": return `${who(last.seat)} ${last.auto ? "(timed out) " : ""}took ${last.from === "discard" ? cardText(last.card!) : "from the deck"}`;
    case "discard": return `${who(last.seat)} ${last.auto ? "(auto) " : ""}threw ${cardText(last.card)}`;
    case "digu": return `${who(last.seat)} called DIGU!`;
    case "dead_round": return "Deck ran out — no score this round";
  }
}

function RoundSummary({ result, view, nameOf, myTeam, finished, seconds, kind }: {
  result: RoundResult; view: PublicView; nameOf: (s: number) => string; myTeam: number; finished: boolean; seconds: number; kind: string;
}) {
  const won = view.totals[myTeam] > view.totals[1 - myTeam];
  const drew = view.totals[0] === view.totals[1];
  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-black/60 p-2">
      <div className="w-full max-w-3xl max-h-[96dvh] overflow-y-auto rounded-3xl bg-white p-3 text-ink">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-widest opacity-60">Round {result.round} of {view.roundsTotal}</p>
            <h2 className="text-xl font-black">{result.winnerSeat === null ? "Dead round" : `${nameOf(result.winnerSeat)} called DIGU!`}</h2>
          </div>
          <div className="flex gap-2 text-center">
            {[myTeam, 1 - myTeam].map((t) => (
              <div key={t} className={`rounded-2xl px-3 py-1 text-white ${t === myTeam ? "bg-lagoon-700" : "bg-coral-600"}`}>
                <div className="text-[10px] opacity-80">{t === myTeam ? "Us" : "Them"} {result.teamPoints[t] > 0 ? "+" : ""}{result.teamPoints[t]}</div>
                <div className="text-xl font-black tabular-nums">{view.totals[t]}</div>
              </div>
            ))}
          </div>
        </div>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {result.seats.map((s) => (
            <li key={s.seat} className={`rounded-2xl p-2 ${s.seat === result.winnerSeat ? "bg-gold-300/50" : "bg-sand-50"}`}>
              <div className="flex items-center justify-between text-sm font-bold">
                <span>{nameOf(s.seat)} <span className="font-normal opacity-50">· {s.seat % 2 === myTeam ? "Us" : "Them"}</span>
                  {s.seat === result.winnerSeat && <span className="ml-1 rounded bg-gold-400 px-1 text-[10px]">DIGU +100</span>}
                  {result.winnerSeat !== null && s.seat !== result.winnerSeat && s.melds.length === 0 && <span className="ml-1 rounded bg-coral-500 px-1 text-[10px] text-white">No meld −100</span>}
                </span>
                <span className={`tabular-nums ${s.points > 0 ? "text-lagoon-700" : s.points < 0 ? "text-coral-600" : ""}`}>{s.points > 0 ? `+${s.points}` : s.points}</span>
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {s.melds.map((m, i) => (
                  <span key={i} className="flex gap-0.5 rounded-md bg-lagoon-100 p-0.5">{m.map((c) => <PlayingCard key={c} card={c} width={24} />)}</span>
                ))}
                {s.deadwood.length > 0 && (
                  <span className="flex gap-0.5 rounded-md bg-coral-500/20 p-0.5">{s.deadwood.map((c) => <PlayingCard key={c} card={c} width={24} />)}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-2 text-center">
          {finished ? (
            <div className="space-y-2">
              <p className="text-lg font-black">{drew ? "It's a draw!" : won ? "You win the match! 🎉" : "Match lost — well played"}</p>
              {kind === "fixture" && <p className="text-sm opacity-70">The result is in the league table.</p>}
              <Link href="/" className="btn-primary">Back home</Link>
            </div>
          ) : (
            <p className="text-sm opacity-70">Next deal in {seconds}s…</p>
          )}
        </div>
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
    <div className="fixed inset-0 z-40 flex justify-end bg-black/40" onClick={onClose}>
      <div className="flex h-full w-full max-w-sm flex-col gap-2 bg-white p-3 text-ink" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-bold">Table chat</h2>
          <button className="btn-ghost min-h-9 px-3" onClick={onClose}>Close</button>
        </div>
        <div ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto">
          {messages.length === 0 && <p className="text-sm opacity-60">No messages yet.</p>}
          {messages.map((m) => (
            <div key={m.id} className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.player_id === meId ? "ml-auto bg-lagoon-800 text-white" : "bg-sand-100"}`}>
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
