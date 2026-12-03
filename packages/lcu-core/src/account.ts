import type { Me } from "./gameflowPick";

/**
 * The Riot ID ("Name#TAG") of the account that is signed in to the League client, from `GET /lol-summoner/v1/current-summoner`.
 * Null when the client is not signed in yet or the answer has no game name or tag line (the client answers an error or an empty
 * record while logging in), so the caller keeps whatever account it already knows.
 */
export function riotIdFromMe(me: Me | null | undefined): string | null {
  const name = typeof me?.gameName === "string" ? me.gameName.trim() : "", tag = typeof me?.tagLine === "string" ? me.tagLine.trim().replace(/^#/, "") : "";
  return name && tag ? `${name}#${tag}` : null;
}

/** What to do with a detected Riot ID: keep the saved one, save the first one, or switch to another account (case-insensitive: Riot IDs are). */
export type AccountChange = "same" | "first" | "switched";
export function accountChange(saved: string, detected: string | null): AccountChange | null {
  if (!detected) return null;                       // nothing detected: keep the saved account untouched
  if (!saved.trim()) return "first";
  return saved.trim().toLowerCase() === detected.toLowerCase() ? "same" : "switched";
}
