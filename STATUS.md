# STATUS

## Current State
- **Revert (Dec 9 2026), owner request:** the last 24 hours of commits (`0df7f23` to `7a18c60`: transform merge, purchase order, 5-item build, champion page layout, direct-component attempts) were reverted; the tree equals `c8ba331` (Dec 6). `git log -S"<keyword>"` finds the old work. Lessons kept: games WITHOUT a timeline (about 75%) only know inventory SLOT order, never use it for purchase order (it split one build into labels like "AD starting with Endless Hunger"); no hand-kept item name lists. Owner decision still valid: build win rates (games of the group) are fine.
- **Backend is the VPS (owner, Dec 9 2026):** the app uses `https://apex-api.damferr.online` (`DEFAULT_BACKEND` in `apps/desktop/src/lib/backend.ts`), not a local API. Any `services/api` change needs a redeploy (`docs/DEPLOY.md`) before it shows; each step reply gives the deploy commands. Only about 25% of games get a timeline (`COLLECT_TIMELINES`); the Dec 2 timeline mapping fix needs `scripts/reset-timelines.mjs` after deploy (backup first) if not yet done.
- **Draft model J (Dec 6 2026) finished:** champion strength carries nearly all the signal; `TERM_WEIGHTS` 0.68 / 0.17 / 0.04, scaling weight 0, pool bonus halved; bot-lane 2v2 and all-five matchups NOT built; re-run `scripts/backtest-draft.mjs` at 2-3x the games. NOT verified in real champ select: win bar near 50%, "Ignore champion win rates". J.1/J.2 top 10 + "Only champions I can pick" works. Draft UI: "Show all" expands in place, sidebar pushes, Compact view and phase timer on the Draft title row.
- **Champion page (Dec 4):** one role switch in the banner drives build, history, counters, synergy; Counters tab; synergy teammate-role filter. **Auto account detection (Dec 3):** `useAccountDetect` reads `current-summoner`, NOT verified on a real client.
- **Server (S.1 to S.6 DONE):** Hetzner, Docker + Caddy, daily backup, per-IP limit, `APEX_ADMIN_TOKEN`, open mode ON. Personal Riot key: do NOT make the server public with it; a production key is needed for a real release.
- **Features built (real data):** Tauri 2 app, LCU connector, draft engine, champion page, tier list, Leaderboard, Live Game (no roles shown), Recap, overlay v1, draft/rune import, Ctrl+K, profile sidebar, `ChampLink`, LP history, Master+ cut-offs.
- Dropped: E.11 global overlay hotkey, exclusive-fullscreen overlay, pings, F.1, mock-LCU work.
- Still NOT verified in the real app: pool chips, radar, live-roles endpoint, ban buttons, Leaderboard layout, Settings layout, E.10 allowlist (`lcu.rs`), overlay drag in game. Not run: build, e2e, Rust, real game.
- Owner decisions: NO rank-tier groups (ranks stay cumulative); NO duo detection. Do not propose either again.
- Rules kept: never `text-base` (use `text-[1rem]`); overlay shows no runes/spells; autoImport/clickActions ON by default. Compliance: `docs/COMPLIANCE.md`. Backlog: queue-agnostic filter, game-end popup switch, store `visionScore`, per-role pool, comfort picks, longer-window pool endpoint.

## Next Step
**K.5b** (spec: `PLAN.md` section 8, "K"): delete `BuildPanel.tsx` (move `RunesColumn` / `SkillBlock` out first, e.g. into `RunesColumn.tsx`); item-set import (`packages/lcu-core/src/items.ts`) and overlay follow the new build order; drop old API fields and dead code (`build.ts` / `buildKinds.ts`). Split into sub-steps in `PLAN.md` if it exceeds ~4 files. Then K.7.
Done Dec 9: K.0 to K.4, K.5a, K.6a, **K.6b** (runes on the setup page are clickable: tree icons, one rune per row, secondary 2 of different rows with oldest dropped, 3 shards; `CustomRunes` in `runes.ts`, `PickSetup.customRunes`; a COMPLETE custom page wins over `runePage` and is written by the existing import; an incomplete one writes nothing; "Back to collected pages" resets; a build-type click clears it). Desktop 194 unit, lcu-core 136, typecheck clean. NOT verified: clickable runes in the real UI and a real champ select import (custom page written to the client); e2e not run.
Known: type naming still uses the OLD finished-item rule (Muramana, not Manamune). `buildGroups` drops rare timeline signatures, which may be why timeline totals fell after the grouping fix (not checked).

## Files to Read Next
1. K.5b: `apps/desktop/src/app/BuildPanel.tsx` (`grep -n` for `RunesColumn`, `SkillBlock`, `BuildPanel`), who imports it (`grep -rn "BuildPanel" apps/desktop/src`), `packages/lcu-core/src/items.ts`, `services/api/src/build.ts` / `buildKinds.ts` (`grep -n` first). 2. Backup / open mode: `scripts/backup-db.sh`, `docs/DEPLOY.md`.

## Do Not Touch
- Lockfiles, `node_modules`, `dist`, `target`, `apps/desktop/src-tauri/gen/`, `apps/desktop/src-tauri/icons/`, `test-results`, `playwright-report`, `*.db`.
- Existing `services/api/src/*.test.ts`, `packages/*` (except named by a step), Rust (`src-tauri/src`) unless a step names it or the owner pastes a compile error.
