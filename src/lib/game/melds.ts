import { cardValue, isMeld, type Card } from "./cards";

/** All 3- and 4-card melds in a hand, as index lists. */
function meldCandidates(cards: Card[]): number[][] {
  const out: number[][] = [];
  const n = cards.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++) {
        if (isMeld([cards[a], cards[b], cards[c]])) out.push([a, b, c]);
        for (let d = c + 1; d < n; d++) if (isMeld([cards[a], cards[b], cards[c], cards[d]])) out.push([a, b, c, d]);
      }
  return out;
}

/**
 * Is this exactly a Digu hand? 10 cards split completely into melds of 3 or 4
 * (with 10 cards that can only be 3 + 3 + 4). Returns the melds or null.
 */
export function findDigu(cards: Card[]): Card[][] | null {
  if (cards.length !== 10) return null;
  const melds = meldCandidates(cards);
  const full = (1 << cards.length) - 1;
  const dead = new Set<number>();

  const go = (used: number): number[][] | null => {
    if (used === full) return [];
    if (dead.has(used)) return null;
    let first = 0;
    while (used & (1 << first)) first++;
    for (const m of melds) {
      if (!m.includes(first)) continue;
      const mask = m.reduce((acc, i) => acc | (1 << i), 0);
      if (used & mask) continue;
      const rest = go(used | mask);
      if (rest) return [m, ...rest];
    }
    dead.add(used);
    return null;
  };

  const res = go(0);
  return res ? res.map((m) => m.map((i) => cards[i])) : null;
}

export interface MeldBreakdown {
  melds: Card[][];
  deadwood: Card[];
  deadwoodPoints: number;
}

/** Best arrangement: disjoint melds that leave the fewest penalty points. */
export function bestMelds(cards: Card[]): MeldBreakdown {
  const melds = meldCandidates(cards);
  const n = cards.length;
  const full = (1 << n) - 1;
  const memo = new Map<number, { pts: number; picks: number[][] }>();

  const go = (used: number): { pts: number; picks: number[][] } => {
    if (used === full) return { pts: 0, picks: [] };
    const hit = memo.get(used);
    if (hit) return hit;
    let first = 0;
    while (used & (1 << first)) first++;
    // Option 1: this card stays as deadwood.
    const skip = go(used | (1 << first));
    let best = { pts: skip.pts + cardValue(cards[first]), picks: skip.picks };
    // Option 2: it goes into a meld.
    for (const m of melds) {
      if (!m.includes(first)) continue;
      const mask = m.reduce((acc, i) => acc | (1 << i), 0);
      if (used & mask) continue;
      const r = go(used | mask);
      if (r.pts < best.pts) best = { pts: r.pts, picks: [m, ...r.picks] };
    }
    memo.set(used, best);
    return best;
  };

  const { pts, picks } = go(0);
  const inMeld = new Set(picks.flat());
  return {
    melds: picks.map((m) => m.map((i) => cards[i])),
    deadwood: cards.filter((_, i) => !inMeld.has(i)),
    deadwoodPoints: pts,
  };
}
