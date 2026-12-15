import { RULES } from "./rules";

/** Two-character card code: rank (A 2-9 T J Q K) + suit (S H D C). e.g. "AS", "TD". */
export type Card = string;

export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K"] as const;
export const SUITS = ["S", "H", "D", "C"] as const;

export const rankOf = (c: Card) => c[0];
export const suitOf = (c: Card) => c[1];
export const rankIndex = (c: Card) => RANKS.indexOf(rankOf(c) as (typeof RANKS)[number]) + 1; // A=1 … K=13
export const cardValue = (c: Card) => RULES.cardValues[rankOf(c)] ?? 0;

export function newDeck(): Card[] {
  return SUITS.flatMap((s) => RANKS.map((r) => r + s));
}

export function isCard(c: unknown): c is Card {
  return typeof c === "string" && c.length === 2 && RANKS.includes(c[0] as never) && SUITS.includes(c[1] as never);
}

/** Fisher–Yates with an injectable integer RNG (crypto on the server, seeded in tests). */
export function shuffle<T>(items: T[], randInt: (maxExclusive: number) => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function isSet(cards: Card[]): boolean {
  if (cards.length < 3 || cards.length > 4) return false;
  const r = rankOf(cards[0]);
  return cards.every((c) => rankOf(c) === r) && new Set(cards.map(suitOf)).size === cards.length;
}

export function isRun(cards: Card[]): boolean {
  if (cards.length < 3 || cards.length > 4) return false;
  const s = suitOf(cards[0]);
  if (!cards.every((c) => suitOf(c) === s)) return false;
  const consecutive = (vals: number[]) => {
    const v = [...vals].sort((a, b) => a - b);
    return v.every((x, i) => i === 0 || x === v[i - 1] + 1);
  };
  const low = cards.map(rankIndex);
  if (consecutive(low)) return true;
  if (RULES.aceHigh && low.includes(1)) return consecutive(low.map((x) => (x === 1 ? 14 : x)));
  return false;
}

export const isMeld = (cards: Card[]) => isSet(cards) || isRun(cards);

/** Display order: by suit then rank (aces low). */
export function sortHand(cards: Card[], by: "suit" | "rank" = "suit"): Card[] {
  return [...cards].sort((a, b) =>
    by === "suit"
      ? SUITS.indexOf(suitOf(a) as never) - SUITS.indexOf(suitOf(b) as never) || rankIndex(a) - rankIndex(b)
      : rankIndex(a) - rankIndex(b) || SUITS.indexOf(suitOf(a) as never) - SUITS.indexOf(suitOf(b) as never),
  );
}
