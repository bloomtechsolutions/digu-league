import { isRun, isSet, sortHand, type Card } from "./cards";
import { bestMelds, findDigu } from "./melds";
import { scoreHand } from "./scoring";

export interface HandGroup {
  cards: Card[];
  kind: "set" | "run" | null; // null = loose cards
}

/**
 * Split the player's own card order into groups: any 4 or 3 neighbouring
 * cards that form a meld are a group; everything else is loose.
 * Lets players see their melds light up as they drag cards around.
 */
export function groupByOrder(order: Card[]): HandGroup[] {
  const groups: HandGroup[] = [];
  let loose: Card[] = [];
  const flush = () => {
    if (loose.length) groups.push({ cards: loose, kind: null });
    loose = [];
  };
  let i = 0;
  while (i < order.length) {
    let matched = false;
    for (const len of [4, 3]) {
      const slice = order.slice(i, i + len);
      if (slice.length === len && (isRun(slice) || isSet(slice))) {
        flush();
        groups.push({ cards: slice, kind: isRun(slice) ? "run" : "set" });
        i += len;
        matched = true;
        break;
      }
    }
    if (!matched) {
      loose.push(order[i]);
      i += 1;
    }
  }
  flush();
  return groups;
}

/** Order a run low-to-high, treating the ace as high when it sits after a king. */
export function orderMeld(meld: Card[]): Card[] {
  if (!isRun(meld)) return sortHand(meld, "suit");
  const low = sortHand(meld, "rank");
  if (low[0][0] === "A" && low.some((c) => c[0] === "K")) return [...low.slice(1), low[0]];
  return low;
}

/** One-tap arrange: melds first (biggest first), then loose cards by suit. */
export function autoArrange(hand: Card[]): Card[] {
  const exact = hand.length === 10 ? findDigu(hand) : null;
  const melds = exact ?? bestMelds(hand).melds;
  const used = new Set(melds.flat());
  const sortedMelds = [...melds].sort((a, b) => b.length - a.length).map(orderMeld);
  return [...sortedMelds.flat(), ...sortHand(hand.filter((c) => !used.has(c)), "suit")];
}

/**
 * Keep the player's custom order when the hand changes: cards still held keep
 * their place, new cards go on the right end.
 */
export function mergeOrder(saved: Card[], hand: Card[]): Card[] {
  const inHand = new Set(hand);
  const kept = saved.filter((c) => inHand.has(c));
  const keptSet = new Set(kept);
  return [...kept, ...hand.filter((c) => !keptSet.has(c))];
}

/** Which card, if thrown, completes 3·3·4? Null if none. */
export function diguDiscard(hand11: Card[], forbidden: Card | null): Card | null {
  if (hand11.length !== 11) return null;
  for (const c of hand11) {
    if (c === forbidden) continue;
    if (findDigu(hand11.filter((x) => x !== c))) return c;
  }
  return null;
}

/** Move one card to a new index. */
export function moveCard(order: Card[], card: Card, toIndex: number): Card[] {
  const from = order.indexOf(card);
  if (from < 0) return order;
  const next = order.filter((c) => c !== card);
  const at = Math.max(0, Math.min(next.length, toIndex > from ? toIndex - 1 : toIndex));
  next.splice(at, 0, card);
  return next;
}

/**
 * What this hand would score if someone else called Digu now
 * (melded cards for you, loose against, −100 with no meld). With 11 cards,
 * assume the chosen card — or the best one — is thrown first.
 */
export function currentScore(hand: Card[], throwing: Card | null): number {
  const score = (h: Card[]) => scoreHand(h, false).points;
  if (hand.length <= 10) return score(hand);
  if (throwing && hand.includes(throwing)) return score(hand.filter((c) => c !== throwing));
  return Math.max(...hand.map((c) => score(hand.filter((x) => x !== c))));
}
