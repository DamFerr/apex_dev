import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GameIcon } from "../components/GameIcon";
import { LowChip, pct, wrClass } from "../components/StatRows";
import { runeParagraphs, type RuneTipData } from "./runeTip";

/** What the tooltip of one rune or shard shows. `desc` is Data Dragon's markup (shards have none), `data` the collected numbers (null on old backends). */
export interface RuneCard { id: number; kind: "rune" | "shard"; name: string; desc?: string; data: RuneTipData | null }

/** Pick rates under 1% need a second decimal to say anything ("0.01%"). */
const pr = (x: number) => pct(x, x < 0.01 ? 2 : 1);

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return <span className="whitespace-nowrap"><span className="text-muted">{label}:</span> <span className="tabular-nums font-semibold">{children}</span></span>;
}

function Card({ card }: { card: RuneCard }) {
  const paras = runeParagraphs(card.desc), d = card.data;
  return (<>
    <div className="flex items-center gap-2.5 px-4 pt-3.5">
      <GameIcon kind={card.kind} id={card.id} size={28} />
      <span className="font-display text-[1rem] font-semibold leading-tight">{card.name}</span>
    </div>
    {paras.length > 0 && <div className="px-4 pt-2.5 space-y-1.5 text-[13px] leading-[1.45] text-text/75">{paras.map((t, i) => <p key={i}>{t}</p>)}</div>}
    {d && <div className="m-3 mt-3 rounded-lg bg-base/60 border border-line/10 px-3 py-2">
      {d.kind === "unpicked"
        ? <div className="text-xs text-muted">Not picked in any of the {d.total.toLocaleString()} games with a full rune page</div>
        : <>
            <div className="flex items-center justify-between gap-3 text-[13px]">
              <Stat label="WR"><span className={wrClass(d.wr)}>{pct(d.wr)}</span></Stat>
              <Stat label="Games">{d.games.toLocaleString()}</Stat>
              <Stat label="PR">{pr(d.pickRate)}</Stat>
            </div>
            <div className="mt-1 flex items-center text-[11px] text-muted tabular-nums">Raw {pct(d.raw)} · 95% range {pct(d.lo, 0)}–{pct(d.hi, 0)}{d.low && <LowChip />}</div>
          </>}
    </div>}
    {!d && <div className="h-3.5" />}
  </>);
}

/**
 * Hover and keyboard-focus tooltip for one rune or shard: icon and name, the rune's description, and the collected win rate (shrunk, with raw rate and
 * 95% range in small print), games and pick rate. Drawn in a portal with fixed coordinates, so no panel clips it; it stays inside the window and flips
 * below the icon when there is no room above. It never takes the mouse, and it is `aria-hidden`: the same facts are in the screen reader text of `RunesColumn`.
 */
export function RuneTooltip({ card, children }: { card: RuneCard; children: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null), box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false), [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const hide = () => { setOpen(false); setPos(null); };

  // Place it once it is drawn (so its size is known), before the browser paints.
  useLayoutEffect(() => {
    if (!open || !anchor.current || !box.current) return;
    const a = anchor.current.getBoundingClientRect(), t = box.current.getBoundingClientRect(), M = 8, G = 10;
    const left = Math.min(Math.max(M, a.left + a.width / 2 - t.width / 2), Math.max(M, window.innerWidth - t.width - M));
    let top = a.top - t.height - G;
    if (top < M) top = Math.min(a.bottom + G, Math.max(M, window.innerHeight - t.height - M));
    setPos({ left, top });
  }, [open, card.id, card.desc, card.data]);

  // A scroll would leave it behind the icon: close it. Escape closes it too.
  useEffect(() => {
    if (!open) return;
    const off = () => { setOpen(false); setPos(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") off(); };
    window.addEventListener("scroll", off, true); window.addEventListener("blur", off); window.addEventListener("keydown", key);
    return () => { window.removeEventListener("scroll", off, true); window.removeEventListener("blur", off); window.removeEventListener("keydown", key); };
  }, [open]);

  return (
    <span ref={anchor} className="inline-flex shrink-0" onMouseEnter={() => setOpen(true)} onMouseLeave={hide} onFocus={() => setOpen(true)} onBlur={hide}>
      {children}
      {open && createPortal(
        <div ref={box} aria-hidden="true" role="tooltip" style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, opacity: pos ? 1 : 0 }}
          className="pointer-events-none fixed z-[60] w-[340px] max-w-[calc(100vw-16px)] rounded-xl bg-surface border border-line/15 shadow-panel transition-opacity duration-150">
          <Card card={card} />
        </div>, document.body)}
    </span>
  );
}
