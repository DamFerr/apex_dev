# STATUS

## Current State
- **U.3 DONE (Dec 18, owner re-check on the VPS):** the reserved light read worker works: `/matches?limit=20` after a restart now `rows` 173.5 ms (was 5,493 ms), `riot` 0 fetched. NEW finding, not fixed: right after a restart the heavy scans are very slow (`/v1/radar-reference` 40.7 s, `/v1/patch-trends` 53.8 s, `/v1/draft/data` 62.4 s, one 52 s SQL over `participants`) and `LOOP BLOCKED` 11.6 / 14.2 / 3.1 s; numbers in `docs/PERF.md`. Assumption: the owner ran the `/matches` check while the Champions page was loading. Backend: needs a redeploy only if not yet done.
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
Owner picks one: **U.3b** (cold heavy scans 40 to 62 s after a restart: look at `memoScan` TTLs, warm-up at boot, an index or pre-aggregated table for the `participants` aggregates, and moving the `LOOP BLOCKED` work off the main thread; measure first) or **U.4** (Champions tab empty for other players; sub-steps U.4a to U.4d). Default if the owner just says go: U.4.

## Files to Read Next
1. `PLAN.md`, only the U.x line the owner names; `docs/PERF.md`.
2. U.3b: `docs/PERF.md`, `services/api/src/reads.ts`, `memoScan` and the `radar-reference` / `patch-trends` / `draft/data` routes in `app.ts` (grep first).
3. U.4: the same plus `apps/desktop/src/lib/api/index.ts`.

## Do Not Touch
- Lockfiles, `node_modules`, `dist`, `target`, `apps/desktop/src-tauri/gen/`, `apps/desktop/src-tauri/icons/`, `test-results`, `playwright-report`, `*.db`.
- Existing `services/api/src/*.test.ts`, `packages/*` (except named by a step), Rust (`src-tauri/src`) unless a step names it or the owner pastes a compile error.
