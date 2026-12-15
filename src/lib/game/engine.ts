import { isCard, newDeck, shuffle, type Card } from "./cards";
import { findDigu } from "./melds";
import { allReady, applyScoring, beginScoring, scoreHand, ScoringError, type ScoringAction, type ScoringState } from "./scoring";
export { scoreHand } from "./scoring";
import { botWantsDiscard, chooseDiscard } from "./bot";
import { RULES } from "./rules";

/**
 * Server-authoritative Digu engine. Pure functions: (state, input, now, rng) -> new state.
 * Seats 0 & 2 are team 0 (home pair); seats 1 & 3 are team 1 (away pair).
 */

export type Phase = "draw" | "discard" | "scoring" | "round_over" | "finished";
export type RandInt = (maxExclusive: number) => number;

export interface SeatResult {
  seat: number;
  hand: Card[];
  melds: Card[][];
  deadwood: Card[];
  points: number;
}

export interface RoundResult {
  round: number;
  winnerSeat: number | null; // null = dead round (stock exhausted)
  teamPoints: [number, number];
  seats: SeatResult[];
}

export type LastEvent =
  | { type: "deal"; seat: number }
  | { type: "draw"; seat: number; from: "stock" | "discard"; card?: Card; auto?: boolean }
  | { type: "discard"; seat: number; card: Card; auto?: boolean }
  | { type: "digu"; seat: number; card: Card }
  | { type: "dead_round" };

export interface GameState {
  v: 1;
  roundsTotal: number;
  round: number;
  firstStarter: number;
  turnSeat: number;
  phase: Phase;
  deadline: number; // epoch ms
  stock: Card[];
  discard: Card[];
  hands: Card[][];
  bots: boolean[];
  takenFromDiscard: Card | null;
  reshuffles: number;
  timeouts: number[];
  results: RoundResult[];
  /** Set while partners are swapping cards after a Digu call. */
  scoring: ScoringState | null;
  seq: number;
  last: LastEvent | null;
}

export type Action =
  | { type: "draw"; from: "stock" | "discard" }
  | { type: "discard"; card: Card }
  | { type: "digu"; card: Card }
  | ScoringAction;

const SCORING_ACTIONS = new Set(["swap", "accept", "reset", "ready"]);

export class MoveError extends Error {}

const teamOf = (seat: number) => seat % 2;
const next = (seat: number) => (seat + 1) % 4;

function isAuto(s: GameState, seat: number) {
  return s.bots[seat] || s.timeouts[seat] >= RULES.timeoutsBeforeAway;
}

function setTurn(s: GameState, seat: number, phase: "draw" | "discard", now: number) {
  s.turnSeat = seat;
  s.phase = phase;
  s.takenFromDiscard = phase === "draw" ? null : s.takenFromDiscard;
  s.deadline = now + (isAuto(s, seat) ? RULES.botDelayMs : RULES.turnSeconds * 1000);
}

export function newGame(opts: { roundsTotal: number; bots: boolean[]; now: number; rng: RandInt }): GameState {
  const s: GameState = {
    v: 1,
    roundsTotal: opts.roundsTotal,
    round: 0,
    firstStarter: opts.rng(4),
    turnSeat: 0,
    phase: "round_over",
    deadline: opts.now,
    stock: [],
    discard: [],
    hands: [[], [], [], []],
    bots: [...opts.bots],
    takenFromDiscard: null,
    reshuffles: 0,
    timeouts: [0, 0, 0, 0],
    results: [],
    scoring: null,
    seq: 0,
    last: null,
  };
  return startRound(s, opts.now, opts.rng);
}

export function startRound(prev: GameState, now: number, rng: RandInt): GameState {
  const s = structuredClone(prev);
  s.round += 1;
  const starter = (s.firstStarter + s.round - 1) % 4;
  const deck = shuffle(newDeck(), rng);
  s.hands = [0, 1, 2, 3].map(() => deck.splice(0, 10));
  s.hands[starter].push(deck.splice(0, 1)[0]); // starter holds 11 and opens by discarding
  s.stock = deck;
  s.discard = [];
  s.takenFromDiscard = null;
  s.reshuffles = 0;
  s.seq += 1;
  s.last = { type: "deal", seat: starter };
  setTurn(s, starter, "discard", now);
  return s;
}

function pushResult(s: GameState, hands: Card[][], winnerSeat: number | null) {
  const seats: SeatResult[] = hands.map((hand, seat) => {
    const r = scoreHand(hand, seat === winnerSeat);
    // Dead round (deck ran out): hands are shown but nobody scores.
    return { seat, hand, melds: r.melds, deadwood: r.deadwood, points: winnerSeat === null ? 0 : r.points };
  });
  const teamPoints: [number, number] = [0, 0];
  for (const r of seats) teamPoints[teamOf(r.seat)] += r.points;
  s.results.push({ round: s.round, winnerSeat, teamPoints, seats });
}

/** Seats that can't take part in swapping (bots, or players who are away) are ready at once. */
const autoReady = (s: GameState) => s.bots.map((b, i) => b || s.timeouts[i] >= RULES.timeoutsBeforeAway);

function endRound(s: GameState, winnerSeat: number | null, now: number) {
  if (winnerSeat === null) {
    pushResult(s, s.hands, null);
    s.phase = s.round >= s.roundsTotal ? "finished" : "round_over";
    s.deadline = now + RULES.roundOverMs;
    return;
  }
  // Digu: partners may swap cards before the round is scored. No time limit.
  s.scoring = beginScoring(s.hands, winnerSeat, autoReady(s));
  s.phase = "scoring";
  s.deadline = allReady(s.scoring) ? now + RULES.botDelayMs : now + 365 * 24 * 3600_000;
}

/** Everyone is Ready: record the round and deal the next one (or finish). */
function finishScoring(prev: GameState, now: number, rng: RandInt): GameState {
  const s = structuredClone(prev);
  const sc = s.scoring!;
  pushResult(s, sc.hands, sc.winnerSeat);
  s.scoring = null;
  s.seq += 1;
  if (s.round >= s.roundsTotal) {
    s.phase = "finished";
    s.deadline = now;
    return s;
  }
  return startRound(s, now, rng);
}

/** Apply a player's move. Throws MoveError for anything illegal. */
export function applyAction(prev: GameState, seat: number, action: Action, now: number, rng: RandInt): GameState {
  if (SCORING_ACTIONS.has(action.type)) {
    if (prev.phase !== "scoring" || !prev.scoring) throw new MoveError("Swapping is only allowed after Digu is called.");
    let sc: ScoringState;
    try {
      sc = applyScoring(prev.scoring, seat, action as ScoringAction, prev.bots.map((b) => !b));
    } catch (e) {
      if (e instanceof ScoringError) throw new MoveError(e.message);
      throw e;
    }
    const s = structuredClone(prev);
    s.scoring = sc;
    s.seq += 1;
    return allReady(sc) ? finishScoring(s, now, rng) : s;
  }
  if (prev.turnSeat !== seat || (prev.phase !== "draw" && prev.phase !== "discard")) {
    throw new MoveError("It isn't your turn.");
  }
  const s = structuredClone(prev);
  const hand = s.hands[seat];

  const move = action as Exclude<Action, ScoringAction>;
  switch (move.type) {
    case "draw": {
      if (s.phase !== "draw") throw new MoveError("You've already drawn — now discard.");
      if (move.from === "discard") {
        const top = s.discard.pop();
        if (!top) throw new MoveError("The discard pile is empty.");
        hand.push(top);
        s.takenFromDiscard = RULES.noImmediateDiscardReturn ? top : null;
        s.last = { type: "draw", seat, from: "discard", card: top };
      } else {
        if (s.stock.length === 0) {
          // Reshuffle everything but the top discard back into the stock (limited per round).
          if (s.reshuffles < RULES.maxReshuffles) {
            const top = s.discard.pop();
            s.stock = shuffle(s.discard, rng);
            s.discard = top ? [top] : [];
            s.reshuffles += 1;
          }
          if (s.stock.length === 0) {
            s.seq += 1;
            s.last = { type: "dead_round" };
            endRound(s, null, now);
            return s;
          }
        }
        hand.push(s.stock.pop()!);
        s.takenFromDiscard = null;
        s.last = { type: "draw", seat, from: "stock" };
      }
      s.phase = "discard";
      s.seq += 1;
      return s;
    }
    case "discard":
    case "digu": {
      if (s.phase !== "discard") throw new MoveError("Draw a card first.");
      if (!isCard(move.card)) throw new MoveError("Unknown card.");
      const idx = hand.indexOf(move.card);
      if (idx < 0) throw new MoveError("That card isn't in your hand.");
      if (move.card === s.takenFromDiscard) {
        throw new MoveError("You can't throw back the card you just picked up.");
      }
      const remaining = hand.filter((_, i) => i !== idx);
      if (move.type === "digu" && !findDigu(remaining)) {
        throw new MoveError("Not Digu yet — you need 3 · 3 · 4 with the other ten cards.");
      }
      s.hands[seat] = remaining;
      s.discard.push(move.card);
      s.seq += 1;
      if (move.type === "digu") {
        s.last = { type: "digu", seat, card: move.card };
        endRound(s, seat, now);
      } else {
        s.last = { type: "discard", seat, card: move.card };
        setTurn(s, next(seat), "draw", now);
      }
      return s;
    }
  }
}

/** A human made a move themselves: they're back, reset their timeout counter. */
export function markActive(s: GameState, seat: number): GameState {
  if (s.timeouts[seat] === 0) return s;
  const c = structuredClone(s);
  c.timeouts[seat] = 0;
  return c;
}

/**
 * Advance the game when a deadline has passed: deal the next round, or play
 * the current turn for a bot / a player who ran out of time. One step per call
 * so clients can animate. Returns null when nothing is due.
 */
export function tick(prev: GameState, now: number, rng: RandInt): GameState | null {
  if (prev.phase === "finished" || now < prev.deadline) return null;
  if (prev.phase === "round_over") return startRound(prev, now, rng);
  if (prev.phase === "scoring") return prev.scoring && allReady(prev.scoring) ? finishScoring(prev, now, rng) : null;

  const seat = prev.turnSeat;
  let s = structuredClone(prev);
  if (!s.bots[seat]) s.timeouts[seat] += 1;

  if (s.phase === "draw") {
    const top = s.discard.at(-1) ?? null;
    const from = s.bots[seat] && botWantsDiscard(s.hands[seat], top) ? "discard" : "stock";
    s = applyAction(s, seat, { type: "draw", from }, now, rng);
    if (s.phase !== "discard") return s; // dead round
    if (s.last?.type === "draw") s.last.auto = !s.bots[seat];
  }
  const choice = chooseDiscard(s.hands[seat], s.takenFromDiscard);
  // A timed-out human never has Digu called for them — they just discard.
  const type = s.bots[seat] ? choice.type : "discard";
  s = applyAction(s, seat, { type, card: choice.card }, now, rng);
  if (s.last?.type === "discard") s.last.auto = !s.bots[seat];
  return s;
}

/** What every seated player may see. Hands of others are only counts until the round ends. */
export interface PublicView {
  round: number;
  roundsTotal: number;
  turnSeat: number;
  phase: Phase;
  deadline: number;
  stockCount: number;
  discardTop: Card | null;
  discardCount: number;
  handCounts: number[];
  takenFromDiscard: Card | null;
  away: boolean[];
  results: RoundResult[];
  totals: [number, number];
  last: LastEvent | null;
  seq: number;
  scoring: (ScoringState & { seatPoints: number[]; teamPoints: [number, number] }) | null;
}

export function publicView(s: GameState): PublicView {
  const totals: [number, number] = [0, 0];
  for (const r of s.results) {
    totals[0] += r.teamPoints[0];
    totals[1] += r.teamPoints[1];
  }
  return {
    round: s.round,
    roundsTotal: s.roundsTotal,
    turnSeat: s.turnSeat,
    phase: s.phase,
    deadline: s.deadline,
    stockCount: s.stock.length,
    discardTop: s.discard.at(-1) ?? null,
    discardCount: s.discard.length,
    handCounts: s.hands.map((h) => h.length),
    takenFromDiscard: s.takenFromDiscard,
    away: s.timeouts.map((t, i) => !s.bots[i] && t >= RULES.timeoutsBeforeAway),
    results: s.results,
    totals,
    last: s.last,
    seq: s.seq,
    scoring: s.scoring
      ? (() => {
          const seatPoints = s.scoring.hands.map((h, i) => scoreHand(h, i === s.scoring!.winnerSeat).points);
          return { ...s.scoring, seatPoints, teamPoints: [seatPoints[0] + seatPoints[2], seatPoints[1] + seatPoints[3]] as [number, number] };
        })()
      : null,
  };
}
