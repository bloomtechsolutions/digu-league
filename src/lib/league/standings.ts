export interface StandingsPair {
  id: string;
  name: string;
  members: string[];
}

export interface StandingsFixture {
  homePairId: string;
  awayPairId: string;
  status: "scheduled" | "in_progress" | "completed" | "void";
  homeTotal: number | null;
  awayTotal: number | null;
}

export interface PointsRule {
  win: number;
  draw: number;
  loss: number;
}

export interface StandingRow {
  position: number;
  pairId: string;
  name: string;
  members: string[];
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gamePointsFor: number;
  gamePointsAgainst: number;
  gamePointsDiff: number;
  leaguePoints: number;
  form: ("W" | "D" | "L")[]; // most recent last, max 5
}

/**
 * League table. Ranking: league points, then total game points scored
 * (the agreed tiebreaker), then game-point difference, then name.
 */
export function computeStandings(
  pairs: StandingsPair[],
  fixtures: StandingsFixture[],
  rule: PointsRule,
): StandingRow[] {
  const rows = new Map<string, Omit<StandingRow, "position">>();
  for (const p of pairs) {
    rows.set(p.id, {
      pairId: p.id,
      name: p.name,
      members: p.members,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      gamePointsFor: 0,
      gamePointsAgainst: 0,
      gamePointsDiff: 0,
      leaguePoints: 0,
      form: [],
    });
  }

  for (const f of fixtures) {
    if (f.status !== "completed" || f.homeTotal == null || f.awayTotal == null) continue;
    const home = rows.get(f.homePairId);
    const away = rows.get(f.awayPairId);
    if (!home || !away) continue;

    apply(home, f.homeTotal, f.awayTotal, rule);
    apply(away, f.awayTotal, f.homeTotal, rule);
  }

  const sorted = [...rows.values()].sort(
    (a, b) =>
      b.leaguePoints - a.leaguePoints ||
      b.gamePointsFor - a.gamePointsFor ||
      b.gamePointsDiff - a.gamePointsDiff ||
      a.name.localeCompare(b.name),
  );

  // Shared positions for exact ties on every criterion that counts.
  let lastKey = "";
  let lastPos = 0;
  return sorted.map((r, i) => {
    const key = `${r.leaguePoints}|${r.gamePointsFor}|${r.gamePointsDiff}`;
    const position = key === lastKey ? lastPos : i + 1;
    lastKey = key;
    lastPos = position;
    return { ...r, position };
  });
}

function apply(
  row: Omit<StandingRow, "position">,
  forPts: number,
  againstPts: number,
  rule: PointsRule,
) {
  row.played += 1;
  row.gamePointsFor += forPts;
  row.gamePointsAgainst += againstPts;
  row.gamePointsDiff = row.gamePointsFor - row.gamePointsAgainst;
  let result: "W" | "D" | "L";
  if (forPts > againstPts) {
    row.won += 1;
    row.leaguePoints += rule.win;
    result = "W";
  } else if (forPts < againstPts) {
    row.lost += 1;
    row.leaguePoints += rule.loss;
    result = "L";
  } else {
    row.drawn += 1;
    row.leaguePoints += rule.draw;
    result = "D";
  }
  row.form = [...row.form, result].slice(-5);
}
