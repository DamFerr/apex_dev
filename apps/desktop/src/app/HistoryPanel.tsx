import type { Role } from "@apex/schema";
import { LengthPanel } from "./LengthPanel";
import { PatchPanel } from "./PatchPanel";

/**
 * Patch history (left) and win rate by game length (right) of one champion in one panel, for the role chosen at the top of the champion page.
 * Below the `xl` width the two stack, so the tables keep room for their columns.
 */
export function HistoryPanel({ id, role }: { id: string; role?: Role }) {
  return (<section className="glass rounded-lg p-5" aria-label="Champion history">
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 xl:gap-0">
      <div className="min-w-0 xl:pr-6"><PatchPanel id={id} role={role} /></div>
      <div className="min-w-0 xl:pl-6 xl:border-l border-line/10"><LengthPanel id={id} role={role} /></div>
    </div>
  </section>);
}
