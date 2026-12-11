# STATUS

## Current State
- **O.4a DONE (Dec 11):** bot-lane term = ADC v enemy support, both directions, in the backtest only (`packages/draft-engine/src/botlane.ts`, `botLane` in `backtest.ts`). Report ends `VERDICT: KEEP/DROP` (KEEP = positive weight and log loss better by more than 2 x se; prior picked on fit games). App and API unchanged, no redeploy. `scripts/backtest-draft.mjs`: default `--last 450000`, reads row by row. draft-engine 152 tests pass; script ran on a synthetic 450k-game DB (38 s, 1.2 GB). NOT run on real data. Two old strict `tsc` errors in `backtest.ts` (`SweepRow.weights`), tests unaffected.
- **Reverted (Dec 9, owner):** `0df7f23`..`7a18c60` (transform merge, purchase order, 5-item build, layout, direct components). Games without a timeline (~75%) only know inventory slot order: never use it as purchase order. No hand-kept item name lists. Build win rates (games of the group) are fine.
- **Backend is the VPS** (`https://apex-api.damferr.online`, `DEFAULT_BACKEND` in `apps/desktop/src/lib/backend.ts`): `services/api` changes need a redeploy (`docs/DEPLOY.md`). ~25% of games get a timeline; run `scripts/reset-timelines.mjs` after deploy (backup first) if not yet done. Personal Riot key: do NOT make the server public with it.
- **Needs redeploy if not done:** O.2 (default patch widens under 500 games), O.3a (`runeStats`; O.3b tooltips need it), N.1 (`?games=`), SEA leaderboard fix, champion role fix. M.9 deployed and checked.
- **Draft model J:** `TERM_WEIGHTS` 0.68 / 0.17 / 0.04, scaling 0, pool bonus halved. Not verified in champ select: win bar near 50%, "Ignore champion win rates".
- **Build = core only (owner):** 3 legendaries + boots + support item (`MAX_LATE = 0`, `MAX_REST_SLOTS = 0`); mid shows tier 3 boots, item set keeps tier 2. Item set import not checked in a client.
- **Owner checked in the real app (Dec 11):** N.1, pool chips, radar, live roles, Leaderboard, Settings, overlay drag, E.10.
- **Not seen / not verified:** looks of K.11, L.1-L.7, O.1, O.3b; account auto-detect on a real client; e2e, Rust.
- Owner decisions: NO rank-tier groups; NO duo detection; no longer ban history. Dropped: E.11, exclusive-fullscreen overlay, pings, F.1, mock-LCU work.
- Rules: never `text-base` (use `text-[1rem]`); overlay shows no runes/spells; autoImport/clickActions ON by default; heavy API reads go through `read(...)` (worker threads), never `store`.
- Backlog: queue-agnostic filter, game-end popup switch, store `visionScore`, per-role pool, comfort picks.

## Next Step
**O.4b**, after the owner pastes the backtest report. KEEP: cross pairs in `store.draftStats` and the `DraftStats` schema, engine term with the printed weights (all four, refitted together). DROP: close O.4 in `PLAN.md`, no app change. Also check the other fitted weights against `TERM_WEIGHTS`.

## Files to Read Next
1. `PLAN.md` O.4 only.
2. `packages/draft-engine/src`: `botlane.ts`, `engine.ts`, `real.ts`, `model.ts`.
3. `services/api/src/store.ts` (`grep -n "draftStats\|roleMatchups"`), `DraftStats` in `packages/schema` (grep).

## Do Not Touch
- Lockfiles, `node_modules`, `dist`, `target`, `apps/desktop/src-tauri/gen/`, `apps/desktop/src-tauri/icons/`, `test-results`, `playwright-report`, `*.db`.
- Existing `services/api/src/*.test.ts`, `packages/*` (except named by a step), Rust (`src-tauri/src`) unless a step names it or the owner pastes a compile error.
