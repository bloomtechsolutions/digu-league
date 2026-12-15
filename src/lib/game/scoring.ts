import { cardValue, type Card } from "./cards";
import { bestMelds, findDigu } from "./melds";
import { RULES } from "./rules";

/**
 * End-of-round scoring and the partner-swap step.
 *
 * After Digu is called the round enters a scoring step: each pair may trade
 * cards one-for-one between partners to raise their score (the caller's hand
 * must still be 3·3·4 afterwards). The app suggests the best swaps; the pair can
 * accept them or make their own. The next round deals when all four are Ready.
 */

export const handValue = (cards: Card[]) => cards.reduce((sum, c) => sum + cardValue(c), 0);

/** Score one hand: caller = bonus + all cards; others = melded − loose, or −100 with no meld. */
export function scoreHand(hand: Card[], isCaller: boolean): { melds: Card[][]; deadwood: Card[]; points: number } {
  if (isCaller) {
    return { melds: findDigu(hand) ?? [], deadwood: [], points: RULES.winnerBonus + handValue(hand) };
  }
  const b = bestMelds(hand);
  if (b.melds.length === 0) return { melds: [], deadwood: hand, points: -RULES.noMeldPenalty };
  return { melds: b.melds, deadwood: b.deadwood, points: handValue(hand) - 2 * b.deadwoodPoints };
}

export const partnerOf = (seat: number) => (seat + 2) % 4;
export const teamSeats = (team: number): [number, number] => [team, team + 2];

export interface Swap {
  /** Card that moves from the first seat of the team to the second. */
  a: Card;
  /** Card that moves from the second seat of the team to the first. */
  b: Card;
}

export interface Suggestion {
  hands: [Card[], Card[]]; // final hands for [team, team + 2]
  swaps: Swap[];
  points: number; // team score with the suggestion
  gain: number; // improvement over no swaps
}

export interface ScoringState {
  winnerSeat: number;
  original: Card[][]; // hands as they were when Digu was called
  hands: Card[][]; // current hands after any swaps
  ready: boolean[];
  suggestions: [Suggestion, Suggestion]; // per team
}

/** The caller's hand must remain a valid 3·3·4 Digu. */
function legal(hands: [Card[], Card[]], callerIdx: number | null) {
  return callerIdx === null || findDigu(hands[callerIdx]) !== null;
}

export function pairScore(hands: [Card[], Card[]], callerIdx: number | null) {
  return scoreHand(hands[0], callerIdx === 0).points + scoreHand(hands[1], callerIdx === 1).points;
}

/**
 * Best one-for-one swaps between two partners (greedy hill-climb: keep taking
 * the single swap that helps most until nothing helps). Fast enough to run on
 * every Digu and good in practice; players can still find their own swaps.
 */
export function suggestSwaps(handA: Card[], handB: Card[], callerIdx: number | null, maxSwaps = 10): Suggestion {
  let hands: [Card[], Card[]] = [[...handA], [...handB]];
  const start = pairScore(hands, callerIdx);
  let current = start;
  const swaps: Swap[] = [];
  const memo = new Map<string, number>();
  const score = (h: [Card[], Card[]]) => {
    const key = [...h[0]].sort().join() + "|" + [...h[1]].sort().join();
    let v = memo.get(key);
    if (v === undefined) {
      v = legal(h, callerIdx) ? pairScore(h, callerIdx) : -Infinity;
      memo.set(key, v);
    }
    return v;
  };

  const apply = (h: [Card[], Card[]], a: Card, b: Card): [Card[], Card[]] => [
    h[0].map((c) => (c === a ? b : c)),
    h[1].map((c) => (c === b ? a : c)),
  ];
  const record = (a: Card, b: Card) => {
    // A card swapped straight back cancels out — collapse it for a cleaner list.
    const undo = swaps.findIndex((s) => s.a === b && s.b === a);
    if (undo >= 0) swaps.splice(undo, 1);
    else swaps.push({ a, b });
  };
  const loose = (h: Card[], isCaller: boolean) => (isCaller ? [] : bestMelds(h).deadwood);

  for (let step = 0; step < maxSwaps * 2; step++) {
    // 1) The single swap that helps most.
    let best: { moves: [Card, Card][]; v: number } | null = null;
    for (const a of hands[0]) {
      for (const b of hands[1]) {
        const v = score(apply(hands, a, b));
        if (v > current && (!best || v > best.v)) best = { moves: [[a, b]], v };
      }
    }
    // 2) If no single swap helps, try two swaps at once using loose cards
    //    (e.g. handing over both halves of a pair so the partner completes a set).
    if (!best) {
      const la = loose(hands[0], callerIdx === 0);
      const lb = loose(hands[1], callerIdx === 1);
      const fromA = la.length >= 2 ? la : hands[0];
      const fromB = lb.length >= 2 ? lb : hands[1];
      for (let i = 0; i < fromA.length; i++)
        for (let j = i + 1; j < fromA.length; j++)
          for (let k = 0; k < hands[1].length; k++)
            for (let l = k + 1; l < hands[1].length; l++) {
              const b1 = hands[1][k], b2 = hands[1][l];
              const v = score(apply(apply(hands, fromA[i], b1), fromA[j], b2));
              if (v > current && (!best || v > best.v)) best = { moves: [[fromA[i], b1], [fromA[j], b2]], v };
            }
      for (let i = 0; i < fromB.length; i++)
        for (let j = i + 1; j < fromB.length; j++)
          for (let k = 0; k < hands[0].length; k++)
            for (let l = k + 1; l < hands[0].length; l++) {
              const a1 = hands[0][k], a2 = hands[0][l];
              const v = score(apply(apply(hands, a1, fromB[i]), a2, fromB[j]));
              if (v > current && (!best || v > best.v)) best = { moves: [[a1, fromB[i]], [a2, fromB[j]]], v };
            }
    }
    if (!best) break;
    for (const [a, b] of best.moves) {
      hands = apply(hands, a, b);
      record(a, b);
    }
    current = best.v;
    if (swaps.length >= maxSwaps) break;
  }
  return { hands, swaps, points: current, gain: current - start };
}

/** Enter the scoring step after a Digu call. */
export function beginScoring(hands: Card[][], winnerSeat: number, autoReady: boolean[]): ScoringState {
  const suggestions = [0, 1].map((team) => {
    const [x, y] = teamSeats(team);
    const callerIdx = winnerSeat === x ? 0 : winnerSeat === y ? 1 : null;
    return suggestSwaps(hands[x], hands[y], callerIdx);
  }) as [Suggestion, Suggestion];
  const sc: ScoringState = {
    winnerSeat,
    original: hands.map((h) => [...h]),
    hands: hands.map((h) => [...h]),
    ready: [...autoReady],
    suggestions,
  };
  // A pair with nobody to decide (two bots / two away players) takes the suggestion.
  for (const team of [0, 1]) {
    const [x, y] = teamSeats(team);
    if (autoReady[x] && autoReady[y]) {
      sc.hands[x] = [...suggestions[team].hands[0]];
      sc.hands[y] = [...suggestions[team].hands[1]];
    }
  }
  return sc;
}

export type ScoringAction =
  | { type: "swap"; give: Card; take: Card }
  | { type: "accept" }
  | { type: "reset" }
  | { type: "ready" };

export class ScoringError extends Error {}

/** Apply a scoring-step action by the player in `seat`. Returns a new ScoringState. */
export function applyScoring(prev: ScoringState, seat: number, action: ScoringAction, humanSeats: boolean[]): ScoringState {
  const sc: ScoringState = structuredClone(prev);
  const partner = partnerOf(seat);
  const team = seat % 2;
  const [x, y] = teamSeats(team);
  const unready = () => {
    for (const s of [x, y]) if (humanSeats[s]) sc.ready[s] = false;
  };

  switch (action.type) {
    case "swap": {
      const mine = sc.hands[seat];
      const theirs = sc.hands[partner];
      if (!mine.includes(action.give)) throw new ScoringError("That card isn't in your hand.");
      if (!theirs.includes(action.take)) throw new ScoringError("That card isn't in your partner's hand.");
      const nextMine = mine.map((c) => (c === action.give ? action.take : c));
      const nextTheirs = theirs.map((c) => (c === action.take ? action.give : c));
      for (const [s, h] of [[seat, nextMine], [partner, nextTheirs]] as [number, Card[]][]) {
        if (s === sc.winnerSeat && !findDigu(h)) throw new ScoringError("The Digu hand must stay 3·3·4 — that swap would break it.");
      }
      sc.hands[seat] = nextMine;
      sc.hands[partner] = nextTheirs;
      unready();
      return sc;
    }
    case "accept": {
      sc.hands[x] = [...sc.suggestions[team].hands[0]];
      sc.hands[y] = [...sc.suggestions[team].hands[1]];
      unready();
      return sc;
    }
    case "reset": {
      sc.hands[x] = [...sc.original[x]];
      sc.hands[y] = [...sc.original[y]];
      unready();
      return sc;
    }
    case "ready": {
      sc.ready[seat] = true;
      return sc;
    }
  }
}

export const allReady = (sc: ScoringState) => sc.ready.every(Boolean);
