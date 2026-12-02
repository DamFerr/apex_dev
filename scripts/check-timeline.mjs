// Read-only check of ONE game: does Riot's timeline list players in the same order as the participantId?
// Usage (inside the api container):  node /tmp/check-timeline.mjs EUW1_8058668779
// It asks Riot for the raw timeline (one request, uses the server's API key) and prints, per participantId, the player Riot says it is
// (info.participants) next to the player the old code assumed (position in metadata.participants), with the start items bought in the first 90 s.
import { createRequire } from "node:module";
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
const id = process.argv[2]; if (!id) { console.error("Usage: node check-timeline.mjs <matchId>"); process.exit(1); }
const key = process.env.RIOT_API_KEY; if (!key) { console.error("RIOT_API_KEY is not set in this container"); process.exit(1); }
const host = { EUW1: "europe", EUN1: "europe", TR1: "europe", RU: "europe", ME1: "europe", NA1: "americas", BR1: "americas", LA1: "americas", LA2: "americas", OC1: "sea", KR: "asia", JP1: "asia", SG2: "sea", PH2: "sea", TH2: "sea", TW2: "sea", VN2: "sea" }[id.split("_")[0]] ?? "europe";
const tl = await (await fetch(`https://${host}.api.riotgames.com/lol/match/v5/matches/${id}/timeline`, { headers: { "X-Riot-Token": key } })).json();
if (!tl.info) { console.error("Riot answered:", JSON.stringify(tl).slice(0, 200)); process.exit(1); }
const v = (await (await fetch("https://ddragon.leagueoflegends.com/api/versions.json")).json())[0];
const dd = (await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/en_US/item.json`)).json()).data, nm = (x) => dd[x]?.name ?? x;
const db = new DatabaseSync(process.env.DB_PATH ?? "apex.db", { readOnly: true });
const who = (puuid) => { const p = db.prepare("SELECT role, champion FROM participants WHERE match_id = ? AND puuid = ?").get(id, puuid); return p ? `${p.role} ${p.champion}` : "(not stored)"; };
const events = tl.info.frames.flatMap((f) => f.events ?? []);
console.log(`info.participants present: ${!!tl.info.participants}\n`);
console.log("participantId | player by info.participants | player the OLD code used (metadata position) | start items (first 90 s)");
let differ = 0;
for (let pid = 1; pid <= 10; pid++) {
  const real = tl.info.participants?.find((p) => p.participantId === pid)?.puuid, old = tl.metadata.participants[pid - 1];
  if (real !== old) differ++;
  const start = events.filter((e) => e.type === "ITEM_PURCHASED" && e.participantId === pid && e.timestamp <= 90000).map((e) => nm(e.itemId)).join(" + ");
  console.log(`${String(pid).padStart(2)} | ${who(real).padEnd(22)} | ${who(old).padEnd(22)} | ${start}${real === old ? "" : "   <-- differs"}`);
}
console.log(`\n${differ} of 10 participantIds point at a different player in the two orders.`);
