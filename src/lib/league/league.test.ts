import { describe, expect, it } from "vitest";
import { generateRoundRobin } from "./fixtures";
import { computeStandings } from "./standings";

const pairKey = (a: string, b: string) => [a, b].sort().join("-");

describe("generateRoundRobin", () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 11, 12])("every pair meets every other once (%i pairs)", (n) => {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    const fx = generateRoundRobin(ids);
    expect(fx.length).toBe((n * (n - 1)) / 2);
    const seen = new Set(fx.map((f) => pairKey(f.homePairId, f.awayPairId)));
    expect(seen.size).toBe(fx.length);
    // No pair plays twice on the same matchday.
    const byDay = new Map<number, string[]>();
    for (const f of fx) {
      const list = byDay.get(f.matchday) ?? [];
      list.push(f.homePairId, f.awayPairId);
      byDay.set(f.matchday, list);
    }
    for (const list of byDay.values()) expect(new Set(list).size).toBe(list.length);
    // Matchday count
    expect(Math.max(...fx.map((f) => f.matchday))).toBe(n % 2 === 0 ? n - 1 : n);
  });

  it("double round robin reverses home and away", () => {
    const fx = generateRoundRobin(["a", "b", "c", "d"], true);
    expect(fx.length).toBe(12);
    const first = fx.filter((f) => f.matchday <= 3);
    const second = fx.filter((f) => f.matchday > 3);
    for (const f of first) {
      expect(second.some((s) => s.homePairId === f.awayPairId && s.awayPairId === f.homePairId)).toBe(true);
    }
  });

  it("handles fewer than two pairs", () => {
    expect(generateRoundRobin([])).toEqual([]);
    expect(generateRoundRobin(["a"])).toEqual([]);
  });
});

describe("computeStandings", () => {
  const pairs = [
    { id: "a", name: "Alpha", members: [] },
    { id: "b", name: "Bravo", members: [] },
    { id: "c", name: "Charlie", members: [] },
  ];
  const rule = { win: 2, draw: 1, loss: 0 };

  it("awards 2/1/0 and breaks ties on total game points", () => {
    const table = computeStandings(
      pairs,
      [
        { homePairId: "a", awayPairId: "b", status: "completed", homeTotal: 300, awayTotal: 120 },
        { homePairId: "b", awayPairId: "c", status: "completed", homeTotal: 250, awayTotal: 200 },
        { homePairId: "c", awayPairId: "a", status: "completed", homeTotal: 210, awayTotal: 210 },
        { homePairId: "a", awayPairId: "c", status: "void", homeTotal: null, awayTotal: null },
        { homePairId: "b", awayPairId: "a", status: "scheduled", homeTotal: null, awayTotal: null },
      ],
      rule,
    );
    expect(table.map((r) => [r.name, r.leaguePoints, r.played])).toEqual([
      ["Alpha", 3, 2],
      ["Bravo", 2, 2],
      ["Charlie", 1, 2],
    ]);
    expect(table[0].gamePointsFor).toBe(510);
    expect(table[0].form).toEqual(["W", "D"]);
  });

  it("uses game points as tiebreaker when league points are level", () => {
    const table = computeStandings(
      pairs,
      [
        { homePairId: "a", awayPairId: "c", status: "completed", homeTotal: 150, awayTotal: 100 },
        { homePairId: "b", awayPairId: "c", status: "completed", homeTotal: 400, awayTotal: 100 },
      ],
      rule,
    );
    expect(table[0].name).toBe("Bravo");
    expect(table[1].name).toBe("Alpha");
    expect(table[0].position).toBe(1);
    expect(table[1].position).toBe(2);
  });

  it("shares positions only on a full tie", () => {
    const table = computeStandings(pairs, [], rule);
    expect(table.every((r) => r.position === 1)).toBe(true);
  });
});
