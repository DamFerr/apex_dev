import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ChampIcon } from "./ChampIcon";
import { resolveChampId, useDdChampions } from "../lib/ddragon";
import { championPath } from "../lib/nav";
import { prefetchChampion } from "../lib/api";

/** A pointer that only passes over an icon must not start requests. */
const HOVER_MS = 150;

/**
 * Handlers that load a champion page's data while something that opens it is hovered or focused. One call serves a whole list: the
 * pointer and the focus are only ever on one entry, so they share the timer.
 */
export function useChampionPrefetch() {
  const qc = useQueryClient(), timer = useRef<ReturnType<typeof setTimeout>>();
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => cancel, []);
  return (id: string) => {
    const arm = () => { cancel(); timer.current = setTimeout(() => void prefetchChampion(qc, id), HOVER_MS); };
    return { onMouseEnter: arm, onMouseLeave: cancel, onFocus: arm, onBlur: cancel };
  };
}

/**
 * Where a champion link goes (always the champion page, with the id spelled the way Data Dragon does, case-insensitive match), plus
 * the handlers that load that page's data when the link is hovered or focused.
 */
function useChampionLink(id: string) {
  const champ = resolveChampId(id, useDdChampions().data), prefetch = useChampionPrefetch();
  return { to: championPath(champ), ...prefetch(champ) };
}

/**
 * A champion's name as a link to its champion page (the same idea as a player's name linking to their profile).
 * Use it inside a row, card or table cell; never inside a button (a link in a button is invalid and breaks keyboard use).
 * `onClick` stops the click from reaching a clickable parent.
 */
export function ChampLink({ id, name, className = "", children }: { id: string; name: string; className?: string; children?: ReactNode }) {
  return <Link {...useChampionLink(id)} title={`Open ${name}`} onClick={(e) => e.stopPropagation()} className={`focus-ring rounded hover:underline ${className}`}>{children ?? name}</Link>;
}

/**
 * A champion icon as a link to its champion page. `alone` means no name link sits next to it, so the icon is the one keyboard stop and is
 * labelled for screen readers; otherwise it is a mouse-only extra target and the name link is the keyboard and screen-reader one.
 */
export function ChampIconLink({ id, name, size, alone = false }: { id: string; name: string; size?: number; alone?: boolean }) {
  return (
    <Link {...useChampionLink(id)} title={`Open ${name}`} onClick={(e) => e.stopPropagation()} className="focus-ring rounded-md shrink-0 hover:brightness-110 transition"
      {...(alone ? { "aria-label": `Open ${name}` } : { "aria-hidden": true, tabIndex: -1 })}>
      <ChampIcon id={id} name={name} size={size} />
    </Link>
  );
}
