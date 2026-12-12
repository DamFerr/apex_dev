import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** True inside a `HoverCard` (its icon and its card): icons there never open a card of their own, so cards never nest. */
const InCard = createContext(false);
export const useInCard = () => useContext(InCard);

/**
 * The one tooltip of the app for game things (items, abilities, runes): shown on mouse hover and keyboard focus, drawn in a portal with fixed
 * coordinates so no panel clips it, kept inside the window, flipped below the icon when there is no room above. It never takes the mouse and is
 * `aria-hidden` (the icon keeps its name for screen readers; callers add hidden text for anything more). Escape, scrolling and losing focus close it.
 */
export function HoverCard({ card, children }: { card: ReactNode; children: ReactNode }) {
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
  }, [open, card]);

  useEffect(() => {
    if (!open) return;
    const off = () => { setOpen(false); setPos(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") off(); };
    window.addEventListener("scroll", off, true); window.addEventListener("blur", off); window.addEventListener("keydown", key);
    return () => { window.removeEventListener("scroll", off, true); window.removeEventListener("blur", off); window.removeEventListener("keydown", key); };
  }, [open]);

  return (
    <InCard.Provider value>
      <span ref={anchor} className="inline-flex shrink-0" onMouseEnter={() => setOpen(true)} onMouseLeave={hide} onFocus={() => setOpen(true)} onBlur={hide}>
        {children}
      </span>
      {open && createPortal(
        <div ref={box} aria-hidden="true" role="tooltip" style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, opacity: pos ? 1 : 0 }}
          className="pointer-events-none fixed z-[60] w-[340px] max-w-[calc(100vw-16px)] rounded-xl bg-surface border border-line/15 shadow-panel transition-opacity duration-150">
          {card}
        </div>, document.body)}
    </InCard.Provider>
  );
}

/** Top of a card: the icon, the name, and one line under it (gold for the price of an item, the key of an ability). */
export function CardHead({ icon, title, sub }: { icon: ReactNode; title: string; sub?: ReactNode }) {
  return (<div className="flex items-center gap-3 px-4 pt-3.5">
    {icon}
    <div className="min-w-0"><div className="font-display text-[1rem] font-semibold leading-tight">{title}</div>{sub && <div className="text-xs font-medium text-gold leading-tight mt-0.5">{sub}</div>}</div>
  </div>);
}
/** The description area of a card. */
export const CardBody = ({ children }: { children: ReactNode }) => <div className="px-4 pt-2.5 pb-3.5 empty:hidden">{children}</div>;
/** The numbers area at the bottom of a card (a rounded strip), and one "Label: value" in it. */
export const CardStats = ({ children }: { children: ReactNode }) => <div className="mx-3 mb-3 rounded-lg bg-base/60 border border-line/10 px-3 py-2">{children}</div>;
export const CardStat = ({ label, children }: { label: string; children: ReactNode }) =>
  <span className="whitespace-nowrap text-[13px]"><span className="text-muted">{label}:</span> <span className="tabular-nums font-semibold">{children}</span></span>;
