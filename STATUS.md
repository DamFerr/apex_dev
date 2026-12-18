# STATUS

## Current State
- **U.3 PART 2 IN PROGRESS (Dec 18; typecheck + api tests, not run on the VPS):** owner's VPS timings are in `docs/PERF.md`: summoner, `/history`, `/champions` are 0 to 80 ms, `/matches?limit=20` is 148 ms before and **31.9 s cold after `docker compose restart api`** (then 1.2 s). Cause not yet proven: (1) cold `match:<id>` rows of the `kv` cache read on the main thread, or (2) matches no longer in `kv` (7-day prune) fetched from Riot behind the limiter. So `/matches` (stored path) now answers `Server-Timing: handler, rows, summaries, riot;desc="N fetched"` (`app.ts`, test `matchesTiming.test.ts`). No fix built yet. Owner feels champion pages, leaderboard and filter changes slightly slower; not explained by the 4 routes above (warm they are fast). Backend change: needs a redeploy.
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
**U.3 part 2, fix** needs the owner first: redeploy, `docker compose restart api`, run `/matches?limit=20` twice, paste the `Server-Timing` line(s) and `docker compose logs api | grep -E "SLOW|LOOP"`. Then: `N` > 0 and `riot` big -> keep `match:` rows out of the 7-day prune or build the summary from stored rows; `summaries` big with `N` = 0 -> move the `kv` match reads to a worker or warm them. Also ask which champion / leaderboard route feels slow (DevTools time or `curl.exe`). If the owner prefers to skip: **U.4** (Champions tab empty for other players; sub-steps U.4a to U.4d), only when the owner says go.

## Files to Read Next
1. `PLAN.md`, only the U.x line the owner names; `docs/PERF.md`.
2. U.3 part 2: `services/api/src/reads.ts`, `rateLimiter.ts`, `playerHistory.ts`, the `/champions` and `/matches` routes in `app.ts` (grep first).
3. U.4: the same plus `apps/desktop/src/lib/api/index.ts`.

## Do Not Touch
- Lockfiles, `node_modules`, `dist`, `target`, `apps/desktop/src-tauri/gen/`, `apps/desktop/src-tauri/icons/`, `test-results`, `playwright-report`, `*.db`.
- Existing `services/api/src/*.test.ts`, `packages/*` (except named by a step), Rust (`src-tauri/src`) unless a step names it or the owner pastes a compile error.
