import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Globe, Layers, Tag } from "lucide-react";
import { TierIcon } from "./TierIcon";
import { useFilterOptions } from "../lib/api";
import { platformName, rankLabel, TIERS } from "../lib/platforms";
import { useUi } from "../lib/store";

/** `name` is the closed-pill text, `count` the games (undefined while loading); the open menu shows `name · 178,155 games`. */
type Opt = { value: string; name: string; count?: number };
/** Under this many games a filter combination is a thin sample: its count is tinted amber in the open menu (display only). */
const LOW_SAMPLE = 1000;
/** 178155 -> "178.2k", 2400000 -> "2.4M", 842 -> "842". */
const compact = (c: number) => (c >= 1e6 ? `${(c / 1e6).toFixed(1)}M` : c >= 1e3 ? `${(c / 1e3).toFixed(1)}k` : String(c));
const menuText = (x: Opt) => x.name + (x.count === undefined ? "" : x.count > 0 ? ` · ${x.count.toLocaleString()} games` : " · no data yet");

type Key = "platform" | "patch" | "rank";
/** Short region code for the badge ("euw1" -> "EUW"). Our own text badge, no flags (flags are not regions, and emoji flags do not render on Windows). */
const REGION_CODE: Record<string, string> = { la1: "LAN", la2: "LAS", sg2: "SEA", oc1: "OCE", me1: "ME", jp1: "JP", tw2: "TW", vn2: "VN", br1: "BR", tr1: "TR", na1: "NA", kr: "KR", ru: "RU", euw1: "EUW", eun1: "EUN" };
const iconFor = (key: Key, value: string): ReactNode => key === "platform"
  ? (value === "all" ? <Globe size={14} aria-hidden className="text-[rgb(var(--pill-muted))]" /> : <span aria-hidden className="inline-grid h-4 min-w-[26px] place-items-center rounded bg-accent/15 px-1 text-[9px] font-semibold tracking-wide text-[rgb(var(--pill-muted))]">{REGION_CODE[value] ?? value.toUpperCase()}</span>)
  : key === "rank" ? <TierIcon tier={value === "all" ? "IRON" : value} size={20} />
  : value === "all" ? <Layers size={14} aria-hidden className="text-[rgb(var(--pill-muted))]" /> : <Tag size={14} aria-hidden className="text-[rgb(var(--pill-muted))]" />;

/**
 * One filter pill. The native <select> stays the accessible and keyboard control (invisible, full size for e2e and screen readers: sr-only, focus shows on the pill);
 * pointer users get a styled menu with icons instead (aria-hidden, mouse only). Closed pill and menu rows share one look: soft grey name, small muted compact count.
 */
function FilterField({ label, k, value, options, face, tip, onChange }: { label: string; k: Key; value: string; options: Opt[]; face: string; tip?: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLSpanElement>(null), shown = options.find((x) => x.value === value)!;
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }, esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const count = (x: Opt) => x.count === undefined ? "" : x.count > 0 ? compact(x.count) : "no data";
  return (
    <div className="flex items-center gap-2 text-xs text-muted"><span aria-hidden>{label}</span>
      <span ref={box} className="relative inline-flex" title={tip}>
        <button type="button" tabIndex={-1} aria-hidden onClick={() => setOpen((v) => !v)} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-raised border border-line/10 pl-2 pr-2 text-sm hover:border-line/20 [:focus-within>&]:ring-2 [:focus-within>&]:ring-accent/70">
          {iconFor(k, value)}<span className="font-medium text-[rgb(var(--pill))]">{face}</span>
          {count(shown) && <span className="text-[11px] tabular-nums text-[rgb(var(--pill-muted))]">· {count(shown)}</span>}
          <ChevronDown size={14} className="text-[rgb(var(--pill-muted))]" />
        </button>
        <select aria-label={label} value={value} className="sr-only" onChange={(e) => onChange(e.target.value)}>
          {options.map((x) => <option key={x.value} value={x.value}>{menuText(x)}</option>)}</select>
        {open && <div aria-hidden className="absolute left-0 top-full z-30 mt-1 max-h-80 min-w-full w-max overflow-y-auto rounded-md border border-line/10 bg-surface py-1 shadow-panel">
          {options.map((x) => <button key={x.value} type="button" tabIndex={-1} onClick={() => { onChange(x.value); setOpen(false); }} title={x.count === undefined ? undefined : menuText(x)}
            className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-sm hover:bg-raised ${x.value === value ? "bg-raised/60" : ""}`}>
            {iconFor(k, x.value)}<span className="flex-1 whitespace-nowrap text-[rgb(var(--pill))]">{x.name}</span>
            {count(x) && <span className={`text-[11px] tabular-nums ${x.count !== undefined && x.count > 0 && x.count < LOW_SAMPLE ? "text-gold" : "text-[rgb(var(--pill-muted))]"}`}>{count(x)}</span>}
            <Check size={14} className={x.value === value ? "text-accent" : "invisible"} /></button>)}
        </div>}
      </span>
    </div>);
}

/**
 * One filter bar for every stats view, so all pages agree on region, patch and rank.
 * Every region and rank is always offered, like the big stats sites; options the collector has not filled in yet say so.
 * Every count follows the other two active filters (with a patch chosen, the regions show their games on that patch only).
 * Ranks are cumulative: "Emerald+" is Emerald IV and everything above it. Patches: only the newest 5 exist, "Last 5 patches" combines them.
 */
export function FilterBar() {
  const f = useUi((s) => s.statsFilter), patch = useUi((s) => s.patch), o = useFilterOptions().data;
  const regionList = [...(o?.platforms ?? [])].sort((a, b) => b.matches - a.matches || platformName(a.id).localeCompare(platformName(b.id)));
  const sum = (l?: { matches: number }[]) => (l ?? []).reduce((s, x) => s + x.matches, 0);
  const regions: Opt[] = [{ value: "all", name: "All regions", count: o ? sum(o.platforms) : undefined }, ...regionList.map((p) => ({ value: p.id, name: platformName(p.id), count: p.matches }))];
  // Apex keeps only the newest 5 patches. A patch saved in the settings that has been removed since falls back to the latest one.
  useEffect(() => {
    if (o?.patches.length && f.patch !== "latest" && f.patch !== "all" && !o.patches.some((p) => p.id === f.patch)) patch({ statsFilter: { ...f, patch: "latest" } });
  }, [o, f, patch]);
  const patches: Opt[] = [{ value: "latest", name: "Latest patch", count: o?.patches.length ? o.patches.filter((p) => (o.latestPatches ?? [o.patches[0].id]).includes(p.id)).reduce((n, p) => n + p.matches, 0) : undefined }, { value: "all", name: "Last 5 patches", count: o ? sum(o.patches) : undefined }, ...(o?.patches ?? []).map((p) => ({ value: p.id, name: `Patch ${p.id}`, count: p.matches }))];
  // "All ranks" is Iron and above, so Iron has no separate entry.
  const ranks: Opt[] = [{ value: "all", name: "All ranks (Iron+)", count: o ? o.ranks.find((r) => r.id === "IRON")?.matches ?? 0 : undefined }, ...TIERS.slice(1).map((t) => ({ value: t, name: rankLabel(t), count: o?.ranks.find((r) => r.id === t)?.matches ?? 0 }))];
  const current = (key: "platform" | "patch" | "rank") => (key === "rank" ? f.rank.replace("+", "").replace(/^IRON$/, "all") : f[key]); // older saved values
  const field = (label: string, key: Key, opts: Opt[]) => {
    const value = current(key), options = opts.some((x) => x.value === value) ? opts : [...opts, { value, name: `${value} (no data)` }];
    // The pill names the newest patch ("Patch 26.23") instead of "Latest patch"; the tooltip keeps the meaning.
    // O.2: while the newest patch has too few games the API widens "latest" to 2 patches; the pill then reads "Patches 26.24 + 26.23".
    const widened = key === "patch" && value === "latest" && (o?.latestPatches?.length ?? 0) > 1 ? o!.latestPatches!.join(" + ") : undefined;
    const face = widened ? `Patches ${widened}` : key === "patch" && value === "latest" && o?.patches.length ? `Patch ${o.patches[0].id}` : options.find((x) => x.value === value)!.name;
    const tip = key === "rank" ? "A rank always means that rank and everything above it" : widened ? `The newest patch has few games, so Latest covers ${widened}` : key === "patch" && value === "latest" ? "Latest patch" : undefined;
    return <FilterField key={key} label={label} k={key} value={value} options={options} face={face} tip={tip} onChange={(v) => patch({ statsFilter: { ...f, [key]: v } })} />;
  };
  return (
    <div role="group" aria-label="Statistics filters" className="flex flex-wrap items-center gap-4 mb-4">
      {field("Region", "platform", regions)}{field("Patch", "patch", patches)}{field("Rank", "rank", ranks)}
      {(f.platform !== "all" || f.patch !== "latest" || current("rank") !== "all") && <button className="focus-ring text-xs text-muted hover:text-text underline rounded" onClick={() => patch({ statsFilter: { platform: "all", patch: "latest", rank: "all" } })}>Reset filters</button>}
    </div>
  );
}
