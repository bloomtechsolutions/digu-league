import { describe, expect, it } from "vitest";
import { cardValue, isMeld, isRun, isSet, newDeck } from "./cards";
import { bestMelds, findDigu } from "./melds";
import { chooseDiscard } from "./bot";
import { applyAction, MoveError, newGame, publicView, scoreHand, tick, type GameState } from "./engine";
import { RULES } from "./rules";

function seeded(seed: number) {
  let a = seed >>> 0;
  return (max: number) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * max);
  };
}

const allCards = (s: GameState) => [...s.stock, ...s.discard, ...s.hands.flat()];

describe("melds", () => {
  it("recognises sets and runs", () => {
    expect(isSet(["7S", "7H", "7D"])).toBe(true);
    expect(isSet(["7S", "7S", "7D"])).toBe(false);
    expect(isSet(["7S", "7H", "7D", "7C"])).toBe(true);
    expect(isRun(["4H", "5H", "6H"])).toBe(true);
    expect(isRun(["4H", "5H", "6D"])).toBe(false);
    expect(isRun(["AS", "2S", "3S"])).toBe(true);
    expect(isRun(["QS", "KS", "AS"])).toBe(true);
    expect(isRun(["KS", "AS", "2S"])).toBe(false); // no wrapping
    expect(isRun(["9C", "TC", "JC", "QC"])).toBe(true);
    expect(isMeld(["2S", "3S"])).toBe(false);
    expect(isMeld(["2S", "3S", "4S", "5S", "6S"])).toBe(false);
  });

  it("finds a 3·3·4 Digu hand", () => {
    const hand = ["7S", "7H", "7D", "4H", "5H", "6H", "9C", "TC", "JC", "QC"];
    const melds = findDigu(hand);
    expect(melds).not.toBeNull();
    expect(melds!.map((m) => m.length).sort()).toEqual([3, 3, 4]);
  });

  it("rejects near misses and needs a search, not greed", () => {
    expect(findDigu(["7S", "7H", "7D", "4H", "5H", "6H", "9C", "TC", "JC", "2D"])).toBeNull();
    // 7H belongs in the run, not the set of 7s — still a valid Digu.
    expect(findDigu(["7S", "7D", "7C", "5H", "6H", "7H", "8H", "KS", "KH", "KD"])).not.toBeNull();
  });

  it("counts deadwood after the best arrangement", () => {
    const b = bestMelds(["7S", "7H", "7D", "4H", "5H", "6H", "KC", "2D", "9S", "AC"]);
    expect(b.deadwood.sort()).toEqual(["2D", "9S", "AC", "KC"].sort());
    expect(b.deadwoodPoints).toBe(10 + 2 + 9 + 15); // ace = 15
  });

  it("bot calls Digu when it can", () => {
    const hand = ["7S", "7H", "7D", "4H", "5H", "6H", "9C", "TC", "JC", "QC", "2D"];
    expect(chooseDiscard(hand, null)).toEqual({ type: "digu", card: "2D" });
  });
});

describe("scoring (house rules)", () => {
  it("Digu caller gets 100 plus the face value of all 10 cards", () => {
    // A♥2♥3♥ (15+2+3) · K♠K♥K♦ (30) · J♥J♦J♠J♣ (40) = 90 → 190
    const hand = ["AH", "2H", "3H", "KS", "KH", "KD", "JH", "JD", "JS", "JC"];
    expect(scoreHand(hand, true).points).toBe(190);
  });

  it("others score melded cards minus loose cards", () => {
    // 7♠7♥7♦ = 21 melded; loose 2♣ 9♦ K♣ A♠ 4♥ 6♣ Q♦ = 2+9+10+15+4+6+10 = 56 → 21 − 56 = −35
    const hand = ["7S", "7H", "7D", "2C", "9D", "KC", "AS", "4H", "6C", "QD"];
    expect(scoreHand(hand, false).points).toBe(-35);
    // Two melds: 7-7-7 (21) + 4♥5♥6♥ (15) = 36; loose 2♣ 9♦ K♣ Q♦ = 31 → +5
    expect(scoreHand(["7S", "7H", "7D", "4H", "5H", "6H", "2C", "9D", "KC", "QD"], false).points).toBe(5);
  });

  it("no meld at all is −100, with no bonus for anyone but the caller", () => {
    expect(scoreHand(["2C", "9D", "KC", "AS", "4H", "6C", "QD", "8S", "TH", "5D"], false).points).toBe(-100);
  });
});

describe("engine", () => {
  it("deals 11 to the starter and 10 to everyone else", () => {
    const s = newGame({ roundsTotal: 3, bots: [false, false, false, false], now: 0, rng: seeded(1) });
    expect(s.hands[s.turnSeat]).toHaveLength(11);
    expect(s.hands.filter((h) => h.length === 10)).toHaveLength(3);
    expect(s.phase).toBe("discard");
    expect(new Set(allCards(s)).size).toBe(52);
  });

  it("enforces turn order and phases", () => {
    const rng = seeded(2);
    const s = newGame({ roundsTotal: 3, bots: [false, false, false, false], now: 0, rng });
    const other = (s.turnSeat + 1) % 4;
    expect(() => applyAction(s, other, { type: "draw", from: "stock" }, 0, rng)).toThrow(MoveError);
    expect(() => applyAction(s, s.turnSeat, { type: "draw", from: "stock" }, 0, rng)).toThrow(/already drawn/);
    expect(() => applyAction(s, s.turnSeat, { type: "discard", card: s.hands[other][0] }, 0, rng)).toThrow(/isn't in your hand/);
    const after = applyAction(s, s.turnSeat, { type: "discard", card: s.hands[s.turnSeat][0] }, 0, rng);
    expect(after.turnSeat).toBe(other);
    expect(after.phase).toBe("draw");
    expect(after.deadline).toBe(RULES.turnSeconds * 1000);
    // Taking the discard means you can't throw it straight back.
    const took = applyAction(after, other, { type: "draw", from: "discard" }, 0, rng);
    expect(() => applyAction(took, other, { type: "discard", card: took.takenFromDiscard! }, 0, rng)).toThrow(/throw back/);
  });

  it("rejects a false Digu call", () => {
    const rng = seeded(3);
    const s = newGame({ roundsTotal: 3, bots: [false, false, false, false], now: 0, rng });
    const hand = s.hands[s.turnSeat];
    const fakeCall = () => applyAction(s, s.turnSeat, { type: "digu", card: hand[0] }, 0, rng);
    if (!findDigu(hand.slice(1))) expect(fakeCall).toThrow(/Not Digu/);
  });

  it("tick does nothing before the deadline", () => {
    const s = newGame({ roundsTotal: 3, bots: [true, true, true, true], now: 0, rng: seeded(4) });
    expect(tick(s, s.deadline - 1, seeded(4))).toBeNull();
  });

  it.each(Array.from({ length: 12 }, (_, i) => i + 1))("plays a full 3-round bot game (seed %i)", (seed) => {
    const rng = seeded(seed);
    let s = newGame({ roundsTotal: 3, bots: [true, true, true, true], now: 0, rng });
    let now = 0;
    let steps = 0;
    while (s.phase !== "finished" && steps < 20_000) {
      now = s.deadline;
      const n = tick(s, now, rng);
      expect(n).not.toBeNull();
      s = n!;
      steps++;
      // 52 unique cards at all times.
      const cards = allCards(s);
      expect(cards).toHaveLength(52);
      expect(new Set(cards).size).toBe(52);
      if (s.phase === "draw") expect(s.hands[s.turnSeat]).toHaveLength(10);
    }
    expect(s.phase).toBe("finished");
    expect(s.results).toHaveLength(3);
    for (const r of s.results) {
      expect(r.teamPoints[0]).toBe(r.seats[0].points + r.seats[2].points);
      expect(r.teamPoints[1]).toBe(r.seats[1].points + r.seats[3].points);
      if (r.winnerSeat !== null) {
        const w = r.seats[r.winnerSeat];
        expect(w.points).toBe(RULES.winnerBonus + w.hand.reduce((a, c) => a + cardValue(c), 0));
        expect(findDigu(w.hand)).not.toBeNull();
        for (const o of r.seats.filter((x) => x.seat !== r.winnerSeat)) {
          if (o.melds.length === 0) expect(o.points).toBe(-RULES.noMeldPenalty);
          else {
            const melded = o.melds.flat().reduce((a, c) => a + cardValue(c), 0);
            const loose = o.deadwood.reduce((a, c) => a + cardValue(c), 0);
            expect(o.points).toBe(melded - loose);
          }
        }
      }
    }
    const v = publicView(s);
    expect(v.totals[0]).toBe(s.results.reduce((a, r) => a + r.teamPoints[0], 0));
    expect(JSON.stringify(v)).not.toContain('"stock"');
  });

  it("auto-plays a human who runs out of time, then marks them away", () => {
    const rng = seeded(9);
    let s = newGame({ roundsTotal: 1, bots: [false, false, false, false], now: 0, rng });
    const seat = s.turnSeat;
    s = tick(s, s.deadline, rng)!;
    expect(s.hands[seat]).toHaveLength(10);
    expect(s.timeouts[seat]).toBe(1);
    expect(s.last).toMatchObject({ type: "discard", seat, auto: true });
  });

  it("a fresh deck has 52 unique cards", () => {
    expect(new Set(newDeck()).size).toBe(52);
  });
});
