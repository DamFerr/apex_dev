import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useDraft } from "./lcu";
import { isTauri } from "./tauri";

/** Read-only LCU path (allowlisted in `lcu.rs`): the champions YOU can pick now, owned plus free rotation, the list the client greys out from. */
export const PICKABLE_PATH = "/lol-champ-select/v1/pickable-champion-ids";
/** While no usable answer has arrived yet (the client fills the list a moment after champ select opens), ask again this often. */
export const PICKABLE_RETRY_MS = 3_000;

/**
 * The client's answer as a set of champion keys, or null when it cannot be used (not a list, no valid ids, empty).
 * Null means "unknown", never "you own nothing": an empty list must not wipe out every suggestion.
 */
export function parsePickable(raw: unknown): Set<number> | null {
  if (!Array.isArray(raw)) return null;
  const ids = raw.filter((x): x is number => typeof x === "number" && Number.isInteger(x) && x > 0);
  return ids.length > 0 ? new Set(ids) : null;
}

/** Candidates for the pick suggestions: only the pickable ones when the filter is on and the list is known, else all. Pure. */
export function filterCandidates(all: number[], pickable: Set<number> | null, only: boolean): number[] {
  return only && pickable ? all.filter((c) => pickable.has(c)) : all;
}

/**
 * Which champions you can pick in this champ select (null = unknown: browser preview, client closed, or not answered yet).
 * Read-only, your own data. Read when champ select opens and retried until the client answers; reset when champ select ends,
 * so a different account in the next lobby is read again.
 */
export function usePickable(): Set<number> | null {
  const connected = useDraft((s) => s.draft.connected), active = useDraft((s) => s.draft.active);
  const [pickable, setPickable] = useState<Set<number> | null>(null);
  useEffect(() => {
    if (!isTauri || !connected || !active) { setPickable(null); return; }
    let dead = false, timer = 0;
    const read = async () => {
      try {
        const next = parsePickable(await invoke<unknown>("lcu_request", { method: "GET", path: PICKABLE_PATH }));
        if (dead) return;
        if (next) { setPickable(next); return; }
      } catch { /* the client is busy or not ready: try again */ }
      if (!dead) timer = window.setTimeout(() => void read(), PICKABLE_RETRY_MS);
    };
    void read();
    return () => { dead = true; window.clearTimeout(timer); };
  }, [connected, active]);
  return pickable;
}
