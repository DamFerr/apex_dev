# STATUS

## Current State
- **U.4b DONE (Dec 18; typecheck + all 518 api tests, NOT run on the VPS, UI not seen):** the profile someone is viewing syncs at NORMAL priority (`history.start(puuid, low = false)`; `ids` and `load` pass `low` to Riot, so it may use the full rate limit instead of the 50% background share), and holds the collector back: `Collector.hold()` (stacking, release-once) makes the workers take no new step until the sync ends (a Riot call already running finishes). A `low` start (for U.4c) keeps the low share and pauses nothing. The U.4a route test now expects `low: false`. Backend: needs a redeploy.
- **U.4a DONE (Dec 18; typecheck + all 515 api tests, NOT run on the VPS, UI not seen):** `syncPlayerHistory` loads the NEWEST games first. New table `player_sync (puuid, complete)`: a run with something to load sets complete=0, sets 1 only when it ran to the end. Complete: only ids after the newest stored game are read. Not complete (first sync, or stopped): all season ids are read (1 call per 100) and stored ones skipped, so a gap is filled. Rows stored before the flag count as complete. `/matches` uses the stored rows only when complete (`storedHistoryCurrent(..., complete)`). Existing sync tests in `playerHistory.test.ts` were rewritten for the new order. Backend: needs a redeploy.
- **U.3 / U.3b1 / U.3b2 DONE (Dec 18):** light read worker (`/matches` `rows` 173 ms); scan answers persisted in `kv` (`memo:`), served expired up to 6x TTL while one background run refreshes them; one-at-a-time boot warm-up. b1 verified on the VPS, b2 not yet (check in `docs/PERF.md`). Still slow, untouched: radar SQL 48 s cold (background now), `DELETE FROM kv` 1.1 to 1.7 s at boot, `/v1/champions` 2.7 s cold. U.3b3 skipped.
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
**U.4a + U.4b check (owner):** redeploy, open the profile of a player Apex has never seen (not your own): the Champions tab should fill with the NEWEST games within seconds (first chunk = 10 games) and keep growing (`/history` `stored` rising, `sync.done` of `total`); `/v1/collector` should show the collector idle in `savedThisRun` while it syncs. Then **U.4c** (background sync of own account / favourites at app start and after each game, `low` via `history.start(puuid, true)`; one-line client call in `lib/api/index.ts`). Later: U.4d ranked first, U.4e skip Riot for matches already in `matches` / match cache, U.4f progress on the profile header.

## Files to Read Next
1. `PLAN.md`, only the U.x line the owner names; `docs/PERF.md`.
2. U.3b2 / U.3b3: `docs/PERF.md`, `cached()` and `ttlOf` in `app.ts` (grep first), `services/api/src/server.ts`, `store.ts` (boot migration, `DELETE FROM kv`, timeline pick; grep first).
3. U.4c: `services/api/src/playerHistory.ts` (`makeHistorySync.start`), `app.ts` `history` block (grep first), `apps/desktop/src/lib/api/index.ts`, where the app learns the own account and favourites.
4. U.4d / U.4e: `playerHistory.ts` (`syncPlayerHistory`, `SyncDeps.ids`), `riot.ts` `matchIds` (`queue` param), `store.ts` matches lookup (grep first).

## Do Not Touch
- Lockfiles, `node_modules`, `dist`, `target`, `apps/desktop/src-tauri/gen/`, `apps/desktop/src-tauri/icons/`, `test-results`, `playwright-report`, `*.db`.
- Existing `services/api/src/*.test.ts`, `packages/*` (except named by a step), Rust (`src-tauri/src`) unless a step names it or the owner pastes a compile error.
