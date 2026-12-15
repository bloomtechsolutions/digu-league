# Digu League

Pairs league for the traditional Maldivian card game Digu.

- **Phase 1:** the competition backbone. Players and PINs, pairs, round-robin fixtures, manual score entry for in-person matches, standings, and a venue results screen.
- **Phase 2:** online tables. Real-time 4-player Digu with server-side dealing, a 45-second turn clock, auto-play on timeout, reconnects and table chat. It also includes friendly tables with bots. Online league matches feed the standings automatically.

**Stack:** Next.js 15 (App Router, TypeScript strict) · Supabase (Postgres, Auth, RLS) · Vercel · Tailwind v4.

## League rules built in

- Pairs (partners sit opposite and combine points), 3 rounds per match.
- Match winner = higher combined total over the 3 rounds. Negative round scores are allowed.
- League points: win 2, draw 1, loss 0. Ranking: league points → total game points → game-point difference.
- Round-robin: every pair meets every other pair once (optional home-and-away double round).

## Set up

1. **Create a Supabase project.** In the SQL editor, run both files in `supabase/migrations/` in order
   (or `supabase db push` with the CLI). The second file adds the game tables to Supabase Realtime.
2. **Auth settings** (Authentication → Providers → Email): turn email sign-in on and **turn off "Confirm email"**.
   Leave the minimum password length at 6. Players never see an email address: their code maps to `<code>@players.digu.local`.
3. **Environment.** Copy `.env.example` to `.env.local` and fill in the values. `LIVE_SCREEN_KEY` can be any long random string.
4. **Install and create the first organiser:**
   ```bash
   npm install
   node --env-file=.env.local scripts/create-admin.mjs "Your Name" SHAIG
   ```
   This prints the organiser's 6-digit PIN.
5. `npm run dev`, then sign in at http://localhost:3000/login.
6. **Deploy to Vercel.** Import the repo and add the same four env vars. Never prefix the service-role key with `NEXT_PUBLIC_`.

## Running a season

1. **Season tab:** start the season.
2. **Players tab:** add each player. The code and PIN appear **once**, with a "Copy login message" button so you can paste them into a chat. Use "Reset PIN" if someone forgets theirs.
3. **Pairs tab:** pick two unpaired players for each pair.
4. **Season tab:** generate fixtures. Once fixtures exist, pairs are locked.
5. **Fixtures tab:** set each match's date, time and table. Mark a match "Live now" while it's being played, then enter the 3 round scores.
   - Changing a saved result requires a reason, and voiding or restoring a match does too. Every change is logged with who made it and when.
6. **Venue screen:** open `https://<your-domain>/live?key=<LIVE_SCREEN_KEY>` on a TV. It refreshes every 15 seconds and shows the standings, live matches, today's or upcoming fixtures, and the latest results.

Players sign in on their phones to see their pair, their position in the table, upcoming matches and results.

## Security

- Every admin action is checked on the server (`requireAdmin`) and again in the database: RLS lets signed-in players read, but only admins can write.
- Results can only change through the `record_fixture_result` and `set_fixture_void` functions, which run in a transaction and write to the audit log. A trigger blocks direct edits to result columns.
- Players can't change their own role. Deactivated players are blocked from signing in.
- The service-role key is used server-side only: for creating players and resetting PINs, for audit writes, and for the keyed live screen.

## Checks

```bash
npm test          # fixture generator + standings logic
npm run typecheck
npm run lint
npm run build
```

## Online play (Phase 2)

**League matches online.** On a fixture's admin page, set "Played" to **Online**. The four players open **Play online → Go to table**. The home pair sits in seats 1 & 3 and the away pair in seats 2 & 4, so partners sit opposite. Cards are dealt automatically once all four are at the table. After 3 rounds the result goes straight into the league table, audited as `result.recorded_online`. An admin can still correct it from the fixture page, with a reason.

**Friendly tables.** Players tap **New table**, share the 6-character code, and the host starts the game. Empty seats are filled with bots. These games don't count for the league.

**How a turn works.** You have 45 seconds to draw (from the stock or the discard pile) and then discard, or to call **DIGU** with a 3·3·4 hand. If time runs out, the server plays a safe draw-and-discard for you. It never calls Digu on your behalf. After 2 missed turns in a row you're marked *Away* and auto-played quickly, until you make a move yourself. Closing the app never freezes the table: anyone still there keeps it moving.

**Scoring and house rules** live in one file, `src/lib/game/rules.ts`:

| Rule | Setting |
|---|---|
| Card values | A = 15, 2–10 = face value, J/Q/K = 10 |
| Digu caller | +100 **plus** the face value of all 10 cards |
| Everyone else, with at least one meld | melded cards count **for** them, loose cards **against** them (best arrangement) |
| Everyone else, with no meld | −100 (no bonus for anyone but the caller) |
| Pair's round score | sum of both partners |
| After Digu | scoring step: partners may swap cards one-for-one (as many as they like) to raise their score; the app suggests the best swaps; the caller's hand must stay 3·3·4; next round deals when all four tap Ready (no time limit; bots and away players are ready automatically) |
| Aces in runs | low (A-2-3) or high (Q-K-A), no wrap-around |
| Discard pile | a card you pick up can't be thrown straight back |
| Deck runs out | discard pile reshuffled, up to 3 times a round, then the round is dead (0–0) |

**How it works.**
- The full deck, stock and all hands live in `game_state`, which only the server can read. Each player receives only their own hand (`game_hands`, protected by RLS). Everyone else sees only card counts until the round ends.
- Every move goes through `/api/games/[id]`, which checks it with the rules engine (`src/lib/game/engine.ts`). The write is atomic and version-checked (`apply_game_state`), so double-taps and races can't corrupt a game.
- There are no background jobs. When a deadline passes, the browsers at the table ask the server to advance it, and the version check makes sure only one of them succeeds.

## Next phase

- **Phase 3:** match history, per-player stats, smarter bots, and a practice mode against bots on harder settings.
