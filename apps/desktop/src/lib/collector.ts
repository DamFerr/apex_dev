import { useQuery } from "@tanstack/react-query";
import { ADMIN_TOKEN_TEXT, PRIVATE_BACKEND_TEXT, adminHeaders } from "./backend";
import { useUi } from "./store";

export interface CollectorStatus { running: boolean; lastError: string | null; fatal: boolean; errorsThisRun: number; savedThisRun: number; matches: number; seeds: number; crawled: number; latestPatch: string | null; ladders: { seeded: number; total: number }; workers: number }

export const useCollector = () => {
  const base = useUi((s) => s.backendUrl);
  return useQuery({ queryKey: ["collector", base], refetchInterval: 4000, retry: false,
    queryFn: async () => { const r = await fetch(`${base}/v1/collector`); if (r.status === 401) throw new Error(PRIVATE_BACKEND_TEXT); if (!r.ok) throw new Error("Backend error"); return (await r.json()) as CollectorStatus; } });
};
/** POSTs carry a custom header so other websites cannot trigger them from your browser. The admin token (S.5c) is sent only when set. */
export async function collectorCommand(base: string, cmd: "start" | "stop", adminToken = ""): Promise<CollectorStatus> {
  const r = await fetch(`${base}/v1/collector/${cmd}`, { method: "POST", headers: { "X-Apex": "1", ...adminHeaders(adminToken) } });
  if (r.status === 401) throw new Error(PRIVATE_BACKEND_TEXT);
  if (r.status === 403 && /admin token/i.test(await r.text().catch(() => ""))) throw new Error(ADMIN_TOKEN_TEXT);
  if (!r.ok) throw new Error("Collector command failed");
  return (await r.json()) as CollectorStatus;   // the server answers with the new status, so no second request is needed
}
