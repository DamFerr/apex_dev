# STATUS

## Current State
- **O.3c + O.5 + O.5b DONE (Dec 12), not seen in the app:** one hover card for items, abilities, runes and summoner spells (`components/HoverCard.tsx`, portal, hover + focus): icon, name, price (items, gold) or key (abilities), description in the game's colours (`components/GameText.tsx` parses Data Dragon markup, never HTML). Abilities also show cooldown / cost / range, spells description + cooldown (`useSpellInfo`, shares the summoner.json request), runes in a rune page the WR / Games / PR strip (`app/RuneTooltip.tsx`). `GameIcon` gives every item, ability and rune icon the card (`tooltip={false}` turns it off; icons inside a card never nest). Off on build-type tab icons and rune page chips. Removed the native `title` of the item cells in `BuildBlock`. Ability cost: a `{{ abilityresourcename }}` type falls back to the champion's own resource (`abilityCost`). Frontend only, no redeploy. Patch limit (5) was already in the repo.
- **O.4 CLOSED (Dec 11): bot-lane term DROPPED** (owner's run, 449,292 games, test 89,859: log loss change -0.0000, se 0.0001). No app change; the backtest still reports it. Fitted weights 0.790 / 0.180 / 0.106 vs shipped 0.68 / 0.17 / 0.04: log loss 0.6888 vs 0.6889, left as is. Two old strict `tsc` errors in `backtest.ts` (`SweepRow.weights`).
- **S.7 DONE and RUN ON THE VPS (Dec 11, owner):** `scripts/backup-db.sh` keeps 3, streams into gzip, refuses to start without 1.5x DB + 2 GB, `flock`, cleans up on failure. Real run after `git pull`: `Backup ok`, 1.4G file (about 38% of the 3.7 GB DB), disk now 38 GB, 14 GB used, 22 GB free (was 12 free). Only the SQLite ExperimentalWarning shows, harmless. Not seen: the failure paths on the VPS (tested only with a fake `docker`).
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
**Owner check list (do it in one go, reply "all fine" or the numbers that are wrong):**
1. Deployed: O.2, O.3a (`runeStats`), N.1, SEA leaderboard fix, champion role fix (docs/DEPLOY.md). Needed for the rune stats in the cards.
2. Item card (champion page build, match detail, live game): icon, name, gold, description in colours; no second native tooltip on the build item cells.
3. Skill card: description + cooldown / cost / range; cost shows "60 Mana", never `{{ abilityresourcename }}` (also a newer champion).
4. Rune card in a rune page (champion page AND draft setup): coloured description + WR / Games / PR strip; shard card: name and numbers.
5. Summoner spell card (champion page, draft setup, match rows, live game). Decision: in the draft setup the spell-pair buttons also open it while you click: keep or turn off?
6. Card position: near the right / bottom window edge it stays inside and flips; Escape or scrolling closes it; light theme colours readable.
7. Still not seen from earlier: K.11, L.1-L.7, O.1, O.3b looks; K.7 (Ezreal, an ADC with 6 items, a support, a jungler, a mid laner with tier 3 boots); item set import in a client; champ select with model J (win bar near 50%, "Ignore champion win rates"); account auto-detect on a real client.

**Q.1 result (Twitch ADC, timeline games only, Dec 13):** only 9,807 of 39,440 ADC games (24.9%) have a timeline, 7,209 with a full core. Crit 89.1%, Crit / On-Hit 4.5% (327 games), AP 3.9% (278 games, win 52.9% vs Crit 57.6%); the cut is 5.0% = 361 games, so the page shows Crit only (8.4% of games hidden). Not a bug: the naming is right (Nashor's > Rabadon's > Zhonya's is AP). Over all roles AP is 8.2% but over half of Twitch AP is off ADC. **Owner decides:** (a) leave, (b) lower `MIN_BUILD_SHARE` 5% to 3% (recommended: Twitch ADC would show Crit, Crit / On-Hit, AP; the cap of 4 builds and the 50 game minimum stay; affects every champion, so I check two or three others with `diag-builds.mts` first).

## Files to Read Next
1. Only `PLAN.md`, the section for the step the owner picks.

## Do Not Touch
- Lockfiles, `node_modules`, `dist`, `target`, `apps/desktop/src-tauri/gen/`, `apps/desktop/src-tauri/icons/`, `test-results`, `playwright-report`, `*.db`.
- Existing `services/api/src/*.test.ts`, `packages/*` (except named by a step), Rust (`src-tauri/src`) unless a step names it or the owner pastes a compile error.
