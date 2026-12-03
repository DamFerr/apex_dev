import { useDraft } from "../lib/lcu";

/** Shown wherever a screen needs your own account and none was detected yet. The account comes from the signed-in League client, nobody types it. */
export function RiotIdPrompt() {
  const connected = useDraft((s) => s.draft.connected);
  return (
    <div className="glass rounded-lg p-6 max-w-xl space-y-1" role="status">
      <div className="font-display text-lg font-semibold">No account detected</div>
      <p className="text-sm text-muted">{connected ? "Waiting for you to sign in to the League client." : "Open the League client and sign in."} Apex finds your account by itself and keeps it on this device.</p>
    </div>
  );
}
