# STATUS

## Current State
- **U.3 PART 1 DONE (Dec 18; typecheck + api tests for app / slowLog / serverTiming, not run on the VPS):** measure-first half. Every API answer now has `Server-Timing: handler;dur=<ms>` (`app.ts` onSend hook, test `serverTiming.test.ts`). `docs/PERF.md` says how to read it and holds the first numbers: synthetic DB (300 player games, 3,300 matches), `playerGames` 0.9 ms, `playerGoldDiffs` 1.1 ms. So suspects (c) poll reads and (d) whole-season reads per page are cheap per call and were NOT changed (no cache built). Still open, only the VPS can show them: (a) history sync + collector sharing the `low` lane (50 calls / 2 min), (b) prefetch on profile open, (e) the 2 read workers (`reads.ts`) shared with heavy scans (a profile read may queue behind them), cold reads on the 3.7 GB file. Client-side timings (tab switch, cold start) not measured. Backend change: needs a redeploy (`docs/DEPLOY.md`) before the header exists.
- **e2e (Dec 18, owner CI after U.1 / U.2): 86 passed, 1 failed:** the U.2 column spec compared x exactly, but a scrollbar shifts the columns ~1 px; now compares within 5 px (`settings.spec.ts`, awaiting re-run). No app bug.
- **U.2 DONE (Dec 18; typecheck + desktop 257 tests, UI not seen):** Settings cards are explicit column stacks (1 / 2 / 3 columns at 1100 / 1700 px, static weights in `lib/settingsColumns.ts`), Advanced animates open inside its own column. New e2e in `settings.spec.ts`. Frontend only.
- **U.1 DONE (Dec 18; specs only, e2e NOT run here):** stale e2e specs fixed ("20 games loaded", Champions chips / sort / Hide low data, Gold @15, Settings > Draft). Owner CI before U.1: 77 passed, 6 failed (those specs); awaiting re-run.
- **P.4b3 / P.4d5 (Dec 17-18, backend, NOT yet redeployed):** `/champions` has `goldDiff15` + `timelineGames`; `/matches` serves season games from stored rows when the store is current. Both need the redeploy.
- **T.1 / T.2 DONE (Dec 18):** multi-column Settings; the 8 Draft checkmarks live in Settings > Draft (`#settings-draft`), the Draft page has an Options gear. Frontend only.
- **P.4a to P.4d4 DONE (Dec 17, git log):** profile icon + Flex card, `RankCard`, Champions tab, stored player history (`player_games`, `/history`, `syncPlayerHistory` oldest first), client prefetch + 20-game pages.
- **R.1, O.x, Q.x, S.7, N.1 and the rest: DONE and owner-checked (Dec 11 to 16), details in git log / PLAN.md.** Draft model J weights 0.68 / 0.17 / 0.04; build = core only; bot-lane term dropped.
- **Backend is the VPS** (`https://apex-api.damferr.online`, `DEFAULT_BACKEND` in `apps/desktop/src/lib/backend.ts`): `services/api` changes need a redeploy (`docs/DEPLOY.md`). Personal Riot key: do NOT make the server public with it. ~25% of games get a timeline.
- **Not run:** e2e, Rust. Owner still to check T.1, T.2, Gold @15, P.4d4, P.4d5, R.1 in the real app.
- Owner decisions: NO rank-tier groups; NO duo detection; no longer ban history. Dropped: E.11, exclusive-fullscreen overlay, pings, F.1, mock-LCU work.
- Rules: never `text-base` (use `text-[1rem]`); overlay shows no runes/spells; autoImport/clickActions ON by default; heavy API reads go through `read(...)` (worker threads), never `store`.
- Backlog: queue-agnostic filter, game-end popup switch, store `visionScore`, per-role pool, comfort picks.

## Next Step
**U.3 part 2** needs the owner first: redeploy the backend, open a profile, paste the `Server-Timing` values (cold + warm) for summoner, `/matches?limit=20`, `/champions`, `/history`, and say what feels slow (tab switch, profile open, Champions tab). Then fix what the numbers show (likely order: read-worker queue, then `low` lane sharing). If the owner prefers to skip measuring: **U.4** (Champions tab empty for other players; sub-steps U.4a stored ranges + newest first, U.4b priority + collector pause, U.4c background sync of own / favourites, U.4d ranked first), only when the owner says go.

## Files to Read Next
1. `PLAN.md`, only the U.x line the owner names; `docs/PERF.md`.
2. U.3 part 2: `services/api/src/reads.ts`, `rateLimiter.ts`, `playerHistory.ts`, the `/champions` and `/matches` routes in `app.ts` (grep first).
3. U.4: the same plus `apps/desktop/src/lib/api/index.ts`.

## Do Not Touch
- Lockfiles, `node_modules`, `dist`, `target`, `apps/desktop/src-tauri/gen/`, `apps/desktop/src-tauri/icons/`, `test-results`, `playwright-report`, `*.db`.
- Existing `services/api/src/*.test.ts`, `packages/*` (except named by a step), Rust (`src-tauri/src`) unless a step names it or the owner pastes a compile error.
