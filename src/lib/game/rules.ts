/**
 * Digu house rules — the one place to change scoring and timing.
 *
 * Scoring each round (confirmed with the league organiser):
 *  - Digu caller: winnerBonus + face value of all 10 cards.
 *  - Everyone else: if they hold at least one meld, melded cards count FOR them
 *    and loose cards count AGAINST them (best arrangement). No meld at all: −noMeldPenalty.
 *  - A pair's round score is the sum of both partners.
 */
export const RULES = {
  /** Seconds a human has for a whole turn (draw + discard). */
  turnSeconds: 45,
  /** Pause before a bot (or a timed-out player) moves. */
  botDelayMs: 1300,
  /** How long the round summary stays up before the next deal. */
  roundOverMs: 10_000,
  /** Bonus for the player who calls Digu (on top of their cards' face value). */
  winnerBonus: 100,
  /** Score for a non-caller holding no meld at all. */
  noMeldPenalty: 100,
  /** Face value of each card. */
  cardValues: { A: 15, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, T: 10, J: 10, Q: 10, K: 10 } as Record<string, number>,
  /** Aces may run low (A-2-3) and high (Q-K-A), but never wrap (K-A-2). */
  aceHigh: true,
  /** A card taken from the discard pile can't be thrown straight back. */
  noImmediateDiscardReturn: true,
  /** Times the discard pile can be reshuffled into the stock per round; after that an empty stock ends the round with no score. */
  maxReshuffles: 3,
  /** After this many consecutive timeouts the seat is auto-played instantly (left the table). */
  timeoutsBeforeAway: 2,
} as const;

export type Rules = typeof RULES;
