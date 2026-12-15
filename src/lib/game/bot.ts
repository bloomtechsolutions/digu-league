import { cardValue, rankIndex, rankOf, suitOf, type Card } from "./cards";
import { bestMelds, findDigu } from "./melds";

/**
 * Hand strength for Digu: completed melds matter most, then "almost" melds
 * (two of a rank, or two suited cards a gap of ≤2 apart), then low penalty points.
 */
export function handScore(hand: Card[]): number {
  const b = bestMelds(hand);
  const melded = hand.length - b.deadwood.length;
  const d = b.deadwood;
  let partial = 0;
  for (let i = 0; i < d.length; i++)
    for (let j = i + 1; j < d.length; j++) {
      if (rankOf(d[i]) === rankOf(d[j])) partial += 1;
      else if (suitOf(d[i]) === suitOf(d[j])) {
        const gap = Math.abs(rankIndex(d[i]) - rankIndex(d[j]));
        if (gap === 1) partial += 1;
        else if (gap === 2) partial += 0.6;
      }
    }
  return melded * 10 + partial * 3 - b.deadwoodPoints * 0.1;
}

/** Should the bot take the top discard? Only if the hand gets genuinely stronger. */
export function botWantsDiscard(hand: Card[], top: Card | null): boolean {
  if (!top) return false;
  const withTop = [...hand, top];
  const after = chooseDiscard(withTop, top);
  if (after.type === "digu") return true;
  return handScore(withTop.filter((c) => c !== after.card)) > handScore(hand) + 2;
}

/** With 11 cards: call Digu if possible, else throw the card whose loss hurts least. */
export function chooseDiscard(hand11: Card[], forbidden: Card | null): { type: "digu" | "discard"; card: Card } {
  const options = hand11.filter((c) => c !== forbidden);
  for (const c of options) {
    if (findDigu(hand11.filter((x) => x !== c))) return { type: "digu", card: c };
  }
  let best = options[0];
  let bestScore = -Infinity;
  for (const c of options) {
    const score = handScore(hand11.filter((x) => x !== c));
    if (score > bestScore || (score === bestScore && cardValue(c) > cardValue(best))) {
      best = c;
      bestScore = score;
    }
  }
  return { type: "discard", card: best };
}
