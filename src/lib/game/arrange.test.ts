import { describe, expect, it } from "vitest";
import { autoArrange, diguDiscard, groupByOrder, mergeOrder, moveCard } from "./arrange";

describe("arranging a hand", () => {
  it("lights up melds in the player's own order, including A-2-3, 3-4-5-6 and 8-9-10-J", () => {
    const g = groupByOrder(["AS", "2S", "3S", "KD", "3H", "4H", "5H", "6H", "8C", "9C", "TC", "JC"]);
    expect(g.map((x) => [x.kind, x.cards.length])).toEqual([
      ["run", 3], [null, 1], ["run", 4], ["run", 4],
    ]);
  });

  it("recognises sets and Q-K-A", () => {
    const g = groupByOrder(["7S", "7H", "7D", "QD", "KD", "AD"]);
    expect(g.map((x) => x.kind)).toEqual(["set", "run"]);
  });

  it("auto-arrange puts melds first and loose cards after", () => {
    const out = autoArrange(["9S", "7D", "7S", "2C", "7H", "4H", "5H", "KC", "6H", "QC"]);
    expect(groupByOrder(out.slice(0, 6)).every((g) => g.kind !== null)).toBe(true);
    expect(groupByOrder(out).filter((g) => g.kind).length).toBe(2);
    expect(out).toHaveLength(10);
  });

  it("auto-arrange shows a complete Digu as 3·3·4", () => {
    const out = autoArrange(["7S", "TC", "4H", "7H", "JC", "5H", "9C", "7D", "QC", "6H"]);
    expect(groupByOrder(out).map((g) => g.cards.length)).toEqual([4, 3, 3]);
  });

  it("keeps custom order and adds new cards at the end", () => {
    expect(mergeOrder(["KD", "AS", "2S"], ["2S", "AS", "9H", "KD"])).toEqual(["KD", "AS", "2S", "9H"]);
  });

  it("finds the throw that completes Digu", () => {
    const hand = ["7S", "7H", "7D", "4H", "5H", "6H", "9C", "TC", "JC", "QC", "2D"];
    expect(diguDiscard(hand, null)).toBe("2D");
    expect(diguDiscard(hand, "2D")).toBeNull();
  });

  it("moves a card left or right", () => {
    expect(moveCard(["A", "B", "C", "D"], "A", 3)).toEqual(["B", "C", "A", "D"]);
    expect(moveCard(["A", "B", "C", "D"], "D", 0)).toEqual(["D", "A", "B", "C"]);
    expect(moveCard(["A", "B", "C", "D"], "B", 4)).toEqual(["A", "C", "D", "B"]);
  });
});
