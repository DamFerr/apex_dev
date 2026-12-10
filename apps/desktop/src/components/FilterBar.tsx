import { useEffect } from "react";
import { ChevronDown } from "lucide-react";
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
  const patches: Opt[] = [{ value: "latest", name: "Latest patch", count: o?.patches.length ? o.patches[0].matches : undefined }, { value: "all", name: "Last 5 patches", count: o ? sum(o.patches) : undefined }, ...(o?.patches ?? []).map((p) => ({ value: p.id, name: `Patch ${p.id}`, count: p.matches }))];
  // "All ranks" is Iron and above, so Iron has no separate entry.
  const ranks: Opt[] = [{ value: "all", name: "All ranks (Iron+)", count: o ? o.ranks.find((r) => r.id === "IRON")?.matches ?? 0 : undefined }, ...TIERS.slice(1).map((t) => ({ value: t, name: rankLabel(t), count: o?.ranks.find((r) => r.id === t)?.matches ?? 0 }))];
  const current = (key: "platform" | "patch" | "rank") => (key === "rank" ? f.rank.replace("+", "").replace(/^IRON$/, "all") : f[key]); // older saved values
  // The pill is a styled face over the native <select> (invisible, full size): keyboard, screen readers and the open menu stay native.
  // Closed pill: the selection in near-white, the count small and muted. Open menu: the full text, low samples in amber.
  const field = (label: string, key: "platform" | "patch" | "rank", opts: Opt[]) => {
    const value = current(key), options = opts.some((x) => x.value === value) ? opts : [...opts, { value, name: `${value} (no data)` }];
    const shown = options.find((x) => x.value === value)!;
    // The pill names the newest patch ("Patch 26.23") instead of "Latest patch"; the tooltip keeps the meaning.
    const face = key === "patch" && value === "latest" && o?.patches.length ? `Patch ${o.patches[0].id}` : shown.name;
    const count = shown.count === undefined ? "" : shown.count > 0 ? compact(shown.count) : "no data";
    return (
      <label className="flex items-center gap-2 text-xs text-muted">{label}
        <span className="relative inline-flex h-8 items-center gap-1.5 rounded-md bg-raised border border-line/10 pl-2.5 pr-2 text-sm focus-within:ring-2 focus-within:ring-accent/70 hover:border-line/20" title={key === "rank" ? "A rank always means that rank and everything above it" : key === "patch" && value === "latest" ? "Latest patch" : undefined}>
          <span aria-hidden className="font-medium text-[rgb(var(--pill))]">{face}</span>
          {count && <span aria-hidden className="text-[11px] tabular-nums text-[rgb(var(--pill-muted))]">· {count}</span>}
          <ChevronDown aria-hidden size={14} className="text-[rgb(var(--pill-muted))]" />
          <select aria-label={label} value={value} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" onChange={(e) => patch({ statsFilter: { ...f, [key]: e.target.value } })}>
            {options.map((x) => <option key={x.value} value={x.value} style={{ color: x.count !== undefined && x.count > 0 && x.count < LOW_SAMPLE ? "rgb(var(--gold))" : "rgb(var(--text))", backgroundColor: "rgb(var(--surface))" }}>{menuText(x)}</option>)}</select>
        </span>
      </label>);
  };
  return (
    <div role="group" aria-label="Statistics filters" className="flex flex-wrap items-center gap-4 mb-4">
      {field("Region", "platform", regions)}{field("Patch", "patch", patches)}{field("Rank", "rank", ranks)}
      {(f.platform !== "all" || f.patch !== "latest" || current("rank") !== "all") && <button className="focus-ring text-xs text-muted hover:text-text underline rounded" onClick={() => patch({ statsFilter: { platform: "all", patch: "latest", rank: "all" } })}>Reset filters</button>}
    </div>
  );
}
