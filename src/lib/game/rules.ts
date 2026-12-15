/**
 * Digu house rules — the one place to change scoring and timing.
 * Defaults follow Gin Rummy card values ("digu" = gin); confirm with your players.
 */
export const RULES = {
  /** Seconds a human has for a whole turn (draw + discard). */
  turnSeconds: 45,
  /** Pause before a bot (or a timed-out player) moves. */
  botDelayMs: 1300,
  /** How long the round summary stays up before the next deal. */
  roundOverMs: 10_000,
  /** Bonus for the player who calls Digu. */
  winnerBonus: 100,
  /** Penalty per card left outside a meld (negative points for the holder). */
  cardValues: { A: 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, T: 10, J: 10, Q: 10, K: 10 } as Record<string, number>,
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
