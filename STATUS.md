# STATUS

## Current State
- **Builds, check done (Dec 8 2026):** owner ran `check-builds.mjs` on Sona and Ezreal against the live backend: RESULT OK, no unsold item listed (Muramana shows as Manamune, Seraph's as Archangel's Staff, Whispering Circlet is in Sona's order). Last commit `95e4f58` is deployed and fine. api 398/398 at that commit.
- **Purchase order (Dec 8 2026, NOT deployed yet):** the build order now also exists as a full purchase sequence like blitz/u.gg "Build order" (components and first boots included, max 8 steps): `purchaseOrder()` in `build.ts` (needs Data Dragon `from`, added in `ddragon.ts`), per variant in `buildKinds.ts`, field `purchaseOrder` in the schema. `itemLayout` (lcu-core) uses it when complete, else the old finished order, so champion page AND item-set import get it; games/wins stay those of the finished order. Overlay and `BuildIcons` still use `buildOrder` (finished items only, by design). api 413/413, lcu-core 132/132, typecheck OK; not run: real data, app, e2e.
- **Owner decision (Dec 8 2026): the win rates are fine. Do NOT change `buildVariants` win-rate counting** (the earlier "inflated win rates" item was a misunderstanding; the owner only ever meant item build ORDER). Do not propose it again.
- **Open build-order observations, unconfirmed, owner to say which matter:** Ezreal shows 3 labels with nearly the same core (Bruiser / On-Hit / AD differ by the order of Manamune and Endless Hunger); Trinity Force is hand-kept as Bruiser (`ITEM_KIND_OVERRIDES`), so Ezreal's main build is named Bruiser; Ezreal start Doran's Blade (a normal start for him, looks fine). Only 25% of games get a timeline (`COLLECT_TIMELINES`).
- **Draft model J (Dec 6 2026) finished:** backtest on 149,842 games: champion strength carries nearly all the signal (4 pp per sd), matchup 1.4 pp, synergy 0.6 pp (noise), composition about 0.5 pp. Shipped `TERM_WEIGHTS` 0.68 / 0.17 / 0.04 (`model.ts`), scaling weight 0 (wrong sign), pool bonus halved. Not building bot-lane 2v2 or all-five-enemies matchups; re-run `scripts/backtest-draft.mjs` when the database has 2-3x the games. NOT verified: real champ select (win bar near 50%, \"Ignore champion win rates\" toggle).
- **Draft UI (Dec 6 2026):** \"Show all\" expands in place; sidebar back to pushing behaviour; Compact view and phase timer on the Draft title row. J.1/J.2 top 10 + \"Only champions I can pick\" works in the real app.
- **Champion page (Dec 4 2026):** one role switch in the banner drives build, history, counters, synergy; Matchups tab is now Counters; Synergy has a teammate-role filter.
- **Auto account detection (Dec 3 2026):** `useAccountDetect` reads `current-summoner` from the LCU, no typed Riot ID. NOT verified on a real client.
- **Timeline player mapping fix (Dec 2 2026):** `extractTimeline` uses `info.participants`. Existing data must be refetched: deploy, then `scripts/reset-timelines.mjs` (backup first); `scripts/check-timeline.mjs <matchId>` verifies one game.
- **Server (S.1 to S.6 DONE):** Hetzner (Docker + Caddy, `docs/DEPLOY.md`), daily backup, per-IP limit, `APEX_ADMIN_TOKEN`, open mode ON (owner confirmed). Built-in default backend `https://apex-api.damferr.online` (`VITE_APEX_BACKEND_URL` overrides). Personal Riot key: do NOT make the server public with it; a production key is needed for a real release.
- **Features built (real data):** Tauri 2 app, LCU connector, draft engine, champion page, tier list, Leaderboard, Live Game (no roles shown), Recap, overlay v1, draft/rune import, Ctrl+K, profile sidebar, `ChampLink`, LP history (`rankPointLabel`, `ladderTickLabel`), Master+ cut-offs, collector Pause/Resume answers at once.
- Dropped: E.11 global overlay hotkey, exclusive-fullscreen overlay, pings, F.1, mock-LCU work.
- Still NOT verified in the real app: pool chips, radar, live-roles endpoint, ban buttons, Leaderboard layout, Settings layout, E.10 allowlist (`lcu.rs`), overlay drag in game. Not run: build, e2e, Rust, real game.
- Owner decisions: NO rank-tier groups (ranks stay cumulative); NO duo detection. Do not propose either again.
- Rules kept: never `text-base` (use `text-[1rem]`); Flash left on the champion page; overlay shows no runes/spells; autoImport/clickActions ON by default. Compliance: `docs/COMPLIANCE.md`. Older decisions: `git log -S"<keyword>"` and `PLAN.md`.
- Backlog: queue-agnostic filter (needs a design call), game-end popup switch, store `visionScore`, per-role pool, comfort picks, longer-window pool endpoint.

## Next Step
Owner: deploy, run `scripts/check-builds.mjs <Champion>` on Sona and Ezreal, check the purchase order looks right, say what is wrong or the next item. Then, if wanted: show it in the Overlay (316 px wide, 8 icons), and the candidates from before (merge same-core build labels, Trinity Force Bruiser override). Needs `COLLECT_TIMELINES=1` and `reset-timelines.mjs` run after the Dec 2 fix.

## Files to Read Next
1. Builds: `services/api/src/build.ts` (`TRANSFORMS`, `canonMap`, `canonRow`, `corePath`, `buildOrder`), `ddragon.ts` (`transformPairs`), `buildKinds.ts` (`extractGame`), `app.ts` (`/v1/champions/:id`, line ~285). 2. Item-set import: `packages/lcu-core/src/items.ts`. 3. Draft model: `packages/draft-engine/src/{model,engine,backtest}.ts`. 4. Backup / open mode: `scripts/backup-db.sh`, `docs/DEPLOY.md`.

## Do Not Touch
- Lockfiles, `node_modules`, `dist`, `target`, `apps/desktop/src-tauri/gen/`, `apps/desktop/src-tauri/icons/`, `test-results`, `playwright-report`, `*.db`.
- Existing `services/api/src/*.test.ts`, `packages/*` (except named by a step), Rust (`src-tauri/src`) unless a step names it or the owner pastes a compile error.
