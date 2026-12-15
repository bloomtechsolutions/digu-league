export interface GeneratedFixture {
  matchday: number;
  homePairId: string;
  awayPairId: string;
}

/**
 * Round-robin schedule (circle method). Every pair meets every other pair once
 * (or twice with `double`, home/away swapped). With an odd number of pairs, one
 * pair sits out each matchday.
 */
export function generateRoundRobin(pairIds: string[], double = false): GeneratedFixture[] {
  const unique = Array.from(new Set(pairIds));
  if (unique.length < 2) return [];

  const BYE = "__bye__";
  const teams = unique.length % 2 === 0 ? [...unique] : [...unique, BYE];
  const n = teams.length;
  const rounds = n - 1;
  const half = n / 2;

  const fixtures: GeneratedFixture[] = [];
  let rotation = [...teams];

  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < half; i++) {
      const a = rotation[i];
      const b = rotation[n - 1 - i];
      if (a === BYE || b === BYE) continue;
      // Alternate home/away so no pair is always "home".
      const swap = (r + i) % 2 === 1;
      fixtures.push({
        matchday: r + 1,
        homePairId: swap ? b : a,
        awayPairId: swap ? a : b,
      });
    }
    // Keep the first team fixed, rotate the rest clockwise.
    rotation = [rotation[0], rotation[n - 1], ...rotation.slice(1, n - 1)];
  }

  if (double) {
    const second = fixtures.map((f) => ({
      matchday: f.matchday + rounds,
      homePairId: f.awayPairId,
      awayPairId: f.homePairId,
    }));
    fixtures.push(...second);
  }

  return fixtures;
}
