import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { accountChange, riotIdFromMe, type Me } from "@apex/lcu-core";
import { useDraft } from "./lcu";
import { isTauri } from "./tauri";
import { useUi } from "./store";
import { toast } from "./toast";

/** How often the signed-in account is looked at while the League client is connected (a log-out / log-in inside the client sends no event). */
export const ACCOUNT_POLL_MS = 15_000;

/**
 * Detects which Riot account is signed in to the League client and keeps it as "my Riot ID" (nobody types it any more).
 * Read-only: one GET of your own `current-summoner` when the client connects, again when the game phase changes, and every 15 s while connected.
 * A detected account replaces the saved one only when it is different; nothing detected (client closed, still logging in) keeps the saved account.
 */
export function useAccountDetect() {
  const connected = useDraft((s) => s.draft.connected), phase = useDraft((s) => s.draft.gameflow);
  useEffect(() => {
    if (!isTauri || !connected) return;
    let dead = false;
    const detect = async () => {
      try {
        const me = await invoke<Me>("lcu_request", { method: "GET", path: "/lol-summoner/v1/current-summoner" });
        const id = riotIdFromMe(me), saved = useUi.getState().myRiotId, change = accountChange(saved, id);
        if (dead || !id || !change || change === "same") return;
        useUi.getState().patch({ myRiotId: id });
        toast(change === "switched" ? `Account switched to ${id}` : `Signed in as ${id}`);
      } catch { /* signed out or the client is busy: keep the saved account, try again */ }
    };
    void detect();
    const t = window.setInterval(() => void detect(), ACCOUNT_POLL_MS);
    return () => { dead = true; window.clearInterval(t); };
  }, [connected, phase]);
}
