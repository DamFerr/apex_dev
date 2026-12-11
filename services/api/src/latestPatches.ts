/** O.2: what the default filter ("latest") means. Right after a patch change the newest patch has only a few games, so the default widens to the last 2 patches. */
export const LATEST_MIN_GAMES = 500; // assumption (owner can change): the newest patch alone needs at least this many games
export const LATEST_FALLBACK_PATCHES = 2;

/** `recent` = kept patches, newest first. Returns the patches "latest" covers and whether the fallback applied. */
export function latestPatches(recent: string[], gamesOf: (patch: string) => number, min = LATEST_MIN_GAMES): { patches: string[]; fallback: boolean } {
  if (recent.length > 1 && gamesOf(recent[0]) < min) return { patches: recent.slice(0, LATEST_FALLBACK_PATCHES), fallback: true };
  return { patches: recent.slice(0, 1), fallback: false };
}
