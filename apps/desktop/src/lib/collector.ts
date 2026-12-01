import { useQuery } from "@tanstack/react-query";
import { ADMIN_TOKEN_TEXT, WRONG_TOKEN_TEXT, adminHeaders, authHeaders } from "./backend";
import { useUi } from "./store";

export interface CollectorStatus { running: boolean; lastError: string | null; fatal: boolean; errorsThisRun: number; savedThisRun: number; matches: number; seeds: number; crawled: number; latestPatch: string | null; ladders: { seeded: number; total: number }; workers: number }

export const useCollector = () => {
  const base = useUi((s) => s.backendUrl), token = useUi((s) => s.accessToken);
  return useQuery({ queryKey: ["collector", base, token], refetchInterval: 4000, retry: false,
    queryFn: async () => { const r = await fetch(`${base}/v1/collector`, { headers: authHeaders(token) }); if (r.status === 401) throw new Error(WRONG_TOKEN_TEXT); if (!r.ok) throw new Error("Backend error"); return (await r.json()) as CollectorStatus; } });
};
/** POSTs carry a custom header so other websites cannot trigger them from your browser. The admin token (S.5c) is sent only when set. */
export async function collectorCommand(base: string, cmd: "start" | "stop", token = "", adminToken = "") {
  const r = await fetch(`${base}/v1/collector/${cmd}`, { method: "POST", headers: { "X-Apex": "1", ...authHeaders(token), ...adminHeaders(adminToken) } });
  if (r.status === 401) throw new Error(WRONG_TOKEN_TEXT);
  if (r.status === 403 && /admin token/i.test(await r.text().catch(() => ""))) throw new Error(ADMIN_TOKEN_TEXT);
  if (!r.ok) throw new Error("Collector command failed");
}
