import { motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, Chip, spring } from "../components/ui";
import { combo } from "../lib/hotkeys";
import { stacks } from "../lib/settingsColumns";
import { useFilterOptions } from "../lib/api";
import { DEFAULT_BACKEND, PRIVATE_BACKEND_TEXT, checkBackend, defaultBackendUrl, isLocalBackend, normalizeBackendUrl, unreachableText } from "../lib/backend";
import { collectorCommand, useCollector } from "../lib/collector";
import { platformName } from "../lib/platforms";
import { toast } from "../lib/toast";
import { useUi, type OverlayCorner, type Theme } from "../lib/store";
import { useDraft } from "../lib/lcu";
import { useOverlayPreview } from "../lib/overlay";
import { isTauri } from "../lib/tauri";

const Card = ({ title, id, children }: { title: string; id?: string; children: ReactNode }) => (
  <section id={id} tabIndex={id ? -1 : undefined} aria-label={title} className="glass rounded-lg p-5 space-y-4 focus:outline-none"><h2 className="font-display text-lg font-semibold">{title}</h2>{children}</section>);
const Row = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2"><div className="min-w-[10rem] flex-1"><div className="text-sm">{label}</div>{hint && <div className="text-[11px] text-muted max-w-sm">{hint}</div>}</div>{children}</div>);

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`focus-ring w-11 h-6 rounded-full p-0.5 flex transition-colors ${on ? "bg-accent justify-end" : "bg-raised justify-start"}`}>
      <motion.span layout transition={spring} className="size-5 rounded-full bg-white" /></button>);
}

function HotkeyField({ id, label }: { id: string; label: string }) {
  const { hotkeys, patch } = useUi(), [rec, setRec] = useState(false);
  useEffect(() => {
    if (!rec) return;
    const h = (e: KeyboardEvent) => { e.preventDefault(); e.stopImmediatePropagation(); /* recording must not also trigger the hotkey */ if (e.key === "Escape") return setRec(false);
      const c = combo(e); if (c) { patch({ hotkeys: { ...hotkeys, [id]: c } }); setRec(false); } };
    window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true);
  }, [rec, id, hotkeys, patch]);
  return <Row label={label}><button onClick={() => setRec(true)} className="focus-ring min-w-36 h-8 px-3 rounded-md bg-raised/60 border border-line/10 text-xs">{rec ? "Press keys… (Esc to cancel)" : hotkeys[id]}</button></Row>;
}

async function testBackend(base: string) {
  const r = await checkBackend(base);
  const who = isLocalBackend(base) ? "Local backend" : "Backend";
  if (r === "ok") toast(`${who} is running and has an API key`, "info");
  else if (r === "no-key") toast("Backend is running but has no API key", "error");
  else if (r === "private") toast(PRIVATE_BACKEND_TEXT, "error");
  else toast(unreachableText(base), "error");
}

/** Collapsed by default: server address, admin token and collector are for the owner, not for normal users.
 *  Opens with a ~150 ms height animation (grid rows 0fr to 1fr; "reduce motion" zeroes it in index.css). Closed content is `invisible`
 *  (not focusable, not read out) once the collapse has finished, and `aria-hidden` for screen readers. */
function Advanced({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-line/10 pt-4">
      <button aria-expanded={open} onClick={() => setOpen(!open)} className="focus-ring text-sm text-muted hover:text-text rounded">{open ? "Hide advanced" : "Advanced"}</button>
      <div aria-hidden={!open} className={`grid transition-[grid-template-rows,visibility] duration-150 ease-out ${open ? "grid-rows-[1fr] visible" : "grid-rows-[0fr] invisible"}`}>
        <div className="overflow-hidden min-h-0"><div className="space-y-4 pt-4">{children}</div></div>
      </div>
    </div>);
}

/** Number of settings columns: 1 in the narrow compact panel, 2 from 1100 px, 3 from 1700 px. */
function useColumnCount(): number {
  const calc = () => typeof window === "undefined" || !window.matchMedia ? 1 : window.matchMedia("(min-width: 1700px)").matches ? 3 : window.matchMedia("(min-width: 1100px)").matches ? 2 : 1;
  const [n, setN] = useState(calc);
  useEffect(() => {
    if (!window.matchMedia) return;
    const qs = [window.matchMedia("(min-width: 1100px)"), window.matchMedia("(min-width: 1700px)")], on = () => setN(calc());
    qs.forEach((q) => q.addEventListener("change", on));
    return () => qs.forEach((q) => q.removeEventListener("change", on));
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  return n;
}

function CollectorRow() {
  const { data } = useCollector(), base = useUi((s) => s.backendUrl), adminToken = useUi((s) => s.adminToken), cover = useFilterOptions(false).data;
  const qc = useQueryClient(), [busy, setBusy] = useState(false);
  // Shows the new state at once (the server also answers instantly) and takes the real status from the reply; on an error the old state comes back.
  const act = async (cmd: "start" | "stop") => {
    if (busy || !data) return; setBusy(true);
    const key = ["collector", base], before = data;
    await qc.cancelQueries({ queryKey: key });   // a poll still in flight must not overwrite the new state with the old one
    qc.setQueryData(key, { ...before, running: cmd === "start" });
    try { qc.setQueryData(key, await collectorCommand(base, cmd, adminToken)); }
    catch (e) { qc.setQueryData(key, before); toast(e instanceof Error && /private|admin token/.test(e.message) ? e.message : unreachableText(base), "error"); }
    finally { setBusy(false); }
  };
  const withData = (cover?.platforms ?? []).filter((p) => p.matches > 0).sort((a, b) => b.matches - a.matches);
  return (
    <Row label="Data collector" hint="Runs by itself whenever the backend is running and covers every region and rank, using half of your Riot rate limit. You can pause it, and everything keeps working with what is already collected.">
      <div className="text-right space-y-2 max-w-md">
        <div className="text-sm" aria-live="polite">{data ? `${data.running ? "Collecting" : "Paused"} · ${data.matches.toLocaleString()} games · ${data.crawled.toLocaleString()} players crawled · ladders ${data.ladders.seeded}/${data.ladders.total}` : "Backend not reachable (check address and token below)"}</div>
        {data && withData.length > 0 && <div className="text-xs text-muted">{withData.map((p) => `${platformName(p.id)} ${p.matches.toLocaleString()}`).join(" · ")}</div>}
        {data?.lastError && <div className={`text-xs ${data.fatal ? "text-bad" : "text-muted"}`}>{data.fatal ? data.lastError : `Recent hiccup, retrying automatically: ${data.lastError}`}</div>}
        <Button variant="ghost" disabled={!data || busy} onClick={() => void act(data?.running ? "stop" : "start")}>{data?.running ? "Pause collector" : "Resume collector"}</Button>
      </div>
    </Row>
  );
}

const CORNERS: [OverlayCorner, string][] = [["top-left", "Top left"], ["top-right", "Top right"], ["bottom-left", "Bottom left"], ["bottom-right", "Bottom right"]];
function OverlayCard() {
  const u = useUi(), { preview, set } = useOverlayPreview();
  const hasSpot = u.overlayMonitor !== null;   // a dragged position is saved: it wins over the corner preset until reset
  return (
    <Card title="In-game overlay">
      <Row label="Show during games" hint={isTauri ? "A small card with the usual build of the champion you locked in (skill order, items), from collected games. It appears only while a game is running and shows nothing that is not already known in champ select. Drag it with the left mouse button to move it; every other click goes to the game, and it never takes the keyboard. Off by default." : "Needs the desktop app (pnpm tauri dev); the browser preview has no overlay window."}>
        <Toggle on={u.overlayEnabled} onChange={(v) => u.patch({ overlayEnabled: v })} label="Show overlay during games" /></Row>
      <Row label="Opacity"><div className="flex items-center gap-3"><input type="range" min={0.4} max={1} step={0.05} value={u.overlayOpacity} aria-label="Overlay opacity" onChange={(e) => u.patch({ overlayOpacity: Number(e.target.value) })} className="w-40 accent-[rgb(var(--accent))]" /><span className="w-10 text-right text-xs tabular-nums text-muted">{Math.round(u.overlayOpacity * 100)}%</span></div></Row>
      <Row label="Position"><div className="flex flex-wrap justify-end gap-2" role="group" aria-label="Overlay position">{CORNERS.map(([k, label]) => <Chip key={k} active={!hasSpot && u.overlayCorner === k} onClick={() => u.patch({ overlayCorner: k, overlayPositions: {}, overlayMonitor: null })}>{label}</Chip>)}</div></Row>
      <Row label="Dragged position" hint="After you drag the card in a game, Apex remembers the spot. Reset puts it back in the chosen corner."><Button variant="ghost" disabled={!hasSpot} onClick={() => u.resetOverlayPosition()}>Reset position</Button></Row>
      <Row label="Preview" hint="Shows the overlay now, wherever you are, to check its position and opacity. It shows the champion from your last champ select.">
        <Button variant="ghost" disabled={!isTauri} aria-pressed={preview} onClick={() => set(!preview)}>{preview ? "Hide preview" : "Show preview"}</Button></Row>
    </Card>);
}

export function Settings() {
  const u = useUi(), themes: Theme[] = ["dark", "light", "colorblind"], connected = useDraft((s) => s.draft.connected);
  const autoImport = useDraft((s) => s.autoImport), setAutoImport = useDraft((s) => s.setAutoImport), spells = useDraft((s) => s.spells), setSpells = useDraft((s) => s.setSpells);
  const items = useDraft((s) => s.items), setItems = useDraft((s) => s.setItems), clickActions = useDraft((s) => s.clickActions), setClickActions = useDraft((s) => s.setClickActions);
  // The gear icon on the Draft page opens /settings?section=draft: bring that card into view and focus it (keyboard and screen readers land there).
  const [params] = useSearchParams(), section = params.get("section");
  useEffect(() => {
    if (section !== "draft") return;
    const el = document.getElementById("settings-draft");
    el?.scrollIntoView({ block: "start", behavior: u.reduceMotion ? "auto" : "smooth" });
    el?.focus({ preventScroll: true });
  }, [section]);   // eslint-disable-line react-hooks/exhaustive-deps
  const cards = [
    { key: "appearance", weight: 6, node: (
      <Card title="Appearance">
        <Row label="Theme"><div className="flex gap-2">{themes.map((t) => <Chip key={t} active={u.theme === t} onClick={() => u.setTheme(t)}>{t === "colorblind" ? "Colorblind-safe" : t[0].toUpperCase() + t.slice(1)}</Chip>)}</div></Row>
        <Row label="Reduce motion" hint="Turns animations off. Also follows your system setting."><Toggle on={u.reduceMotion} onChange={u.setReduceMotion} label="Reduce motion" /></Row>
        <Row label="Auto compact in champ select" hint="Shrinks the window to a narrow panel when champ select starts, and restores it after."><Toggle on={u.autoCompact} onChange={(v) => u.patch({ autoCompact: v })} label="Auto compact" /></Row>
        <Row label="Open Draft when champ select starts" hint="Switches Apex to the Draft page the moment a draft begins. Only moves inside Apex."><Toggle on={u.autoOpenDraft} onChange={(v) => u.patch({ autoOpenDraft: v })} label="Open Draft automatically" /></Row>
        <Row label="Open setup when you lock in" hint="From the Draft page, opens the rune, spell and build setup of your locked champion. Never moves you off another page."><Toggle on={u.autoOpenSetup} onChange={(v) => u.patch({ autoOpenSetup: v })} label="Open setup automatically" /></Row>
      </Card>
    ) },
    { key: "champselect", weight: 2, node: (
      <Card id="settings-draft" title="Draft">
        <Row label="My champion pool" hint="Favours champions you have mastery on and play in this role. Mastery counts more than recent games. Needs a detected account and a loaded pool; without them it is skipped."><Toggle on={u.draftPool} onChange={(v) => u.patch({ draftPool: v })} label="My champion pool" /></Row>
        <Row label="Only pickable" hint="Hides champions you do not own (free rotation counts as owned), so every suggestion can be locked in. If the League client has not reported what you can pick yet, all champions are shown."><Toggle on={u.draftPickableOnly} onChange={(v) => u.patch({ draftPickableOnly: v })} label="Only pickable" /></Row>
        <Row label="Ignore win rates" hint={`Ranks by matchups, synergies and team composition only, like DraftGap's option of the same name. Strong champions no longer win just for being strong. The percentages then mean "better than an even draft", not a real win chance.`}><Toggle on={u.ignoreStrength} onChange={(v) => u.patch({ ignoreStrength: v })} label="Ignore win rates" /></Row>
        <Row label="Hovered champions" hint="Also counts the champions teammates and opponents are hovering, not only locked picks, in the win bar, composition and suggestions. A hover can change any second, so treat it as a preview. Your own hover is never counted."><Toggle on={u.useHovers} onChange={(v) => u.patch({ useHovers: v })} label="Hovered champions" /></Row>
        <Row label="Set spells" hint="Also writes the summoner spells of the build when you import."><Toggle on={spells} onChange={setSpells} label="Set spells" /></Row>
        <Row label="Item sets" hint="Also writes the item set of the build when you import."><Toggle on={items} onChange={setItems} label="Item sets" /></Row>
        <Row label="Auto-import" hint="Imports the runes, spells and items as soon as you lock in."><Toggle on={autoImport} onChange={setAutoImport} label="Auto-import" /></Row>
        {isTauri && <Row label="Client clicks" hint="Adds buttons to the suggestions that act on YOUR own turn: Hover your pick before and during the bans, Ban on your ban turn, Lock in on your pick turn (Ban and Lock in ask you to confirm). One click = one action, nothing happens automatically."><Toggle on={clickActions} onChange={setClickActions} label="Client clicks" /></Row>}
      </Card>
    ) },
    { key: "overlay", weight: 5, node: (
      <Card title="Champ select">
        <Row label="Flash key" hint="Which key your Flash is on in the game: D (left) or F (right). Only used when Apex sets your spells in champ select. On the champion page Flash is always shown on the left; a player's own games and the live game show their real order. Pairs without Flash are left as they are.">
          <div className="flex gap-2" role="group" aria-label="Flash key">{(["D", "F"] as const).map((k) => <Chip key={k} active={u.flashSlot === k} onClick={() => u.patch({ flashSlot: k })}>{k === "D" ? "D (left)" : "F (right)"}</Chip>)}</div></Row>
      </Card>
    ) },
    { key: "client", weight: 2, node: (
      <OverlayCard />
    ) },
    { key: "data", weight: 5, node: (
      <Card title="League client">
        <Row label="Status" hint="Apex finds the client by itself. If League isn’t in C:\Riot Games\League of Legends, set the LOL_LOCKFILE environment variable.">
          <span className="flex items-center gap-2 text-sm"><span className={`size-1.5 rounded-full ${connected ? "bg-good" : "bg-gold"}`} />{connected ? "Connected" : "Not detected"}</span></Row>
      </Card>
    ) },
    { key: "draft", weight: 9, node: (
      <Card title="Data">
        <Row label="Your account" hint="Detected from the signed-in League client and kept on this device until another account signs in. Home, Profile and the Draft assistant use it.">
          <span className="text-sm" role="status">{u.myRiotId || <span className="text-muted">No account detected</span>}</span></Row>
        <Row label="Refresh my rank after each game" hint="When a game you played ends, Apex looks up your own rank again (twice, 30 s and 2 min later) so Home, Profile and LP history are current. Needs a detected account and the League client; nothing else is looked up.">
          <Toggle on={u.autoRefreshRank} onChange={(v) => u.patch({ autoRefreshRank: v })} label="Refresh my rank after each game" /></Row>
        <Advanced>
          {(u.adminToken.trim() !== "" || isLocalBackend(u.backendUrl)) && <CollectorRow />}
          <Row label="Backend address" hint={`Where Apex gets its data. Built in: ${DEFAULT_BACKEND}. Change it only if the server moves; clear the field to go back to the default.`}>
          <input aria-label="Backend address" defaultValue={u.backendUrl} key={u.backendUrl} spellCheck={false} placeholder={DEFAULT_BACKEND} className="focus-ring h-8 w-64 px-3 rounded-md bg-raised/60 border border-line/10 text-sm placeholder:text-muted"
            onBlur={(e) => { if (e.target.value.trim() === "") { const d = defaultBackendUrl(import.meta.env.VITE_APEX_BACKEND_URL); e.target.value = d; if (d !== u.backendUrl) u.patch({ backendUrl: d }); return; } const v = normalizeBackendUrl(e.target.value); if (!v) { toast("Enter a full address such as https://apex.example.com", "error"); e.target.value = u.backendUrl; } else if (v !== u.backendUrl) u.patch({ backendUrl: v }); else e.target.value = v; }}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></Row>
          <Row label="Admin token" hint="Owner only: needed to pause or resume the collector on a server that has APEX_ADMIN_TOKEN set. Stored on this device, sent only with those two commands. Leave empty otherwise.">
          <input aria-label="Admin token" type="password" autoComplete="off" defaultValue={u.adminToken} key={`admin-${u.adminToken}`} spellCheck={false} placeholder="(none)" className="focus-ring h-8 w-64 px-3 rounded-md bg-raised/60 border border-line/10 text-sm placeholder:text-muted"
            onBlur={(e) => { const v = e.target.value.trim(); if (v !== u.adminToken) u.patch({ adminToken: v }); }}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></Row>
          <Row label="Connection" hint="Checks that the backend answers and is open."><Button variant="ghost" onClick={() => void testBackend(u.backendUrl)}>Test connection</Button></Row>
        </Advanced>
      </Card>
    ) },
    { key: "hotkeys", weight: 3, node: (
      <Card title="Hotkeys">
        <Row label="Command palette"><kbd className="rounded border border-line/15 px-2 py-1 text-xs text-muted">Ctrl+K (fixed)</kbd></Row>
        <HotkeyField id="compactToggle" label="Toggle compact mode" />
        <p className="text-[11px] text-muted">Hotkeys work while Apex is focused.</p>
      </Card>
    ) },
    { key: "privacy", weight: 3, node: (
      <Card title="Privacy">
        <Row label="Local data" hint="Settings and recent searches are stored only on this device. No Riot API key is ever stored in the app.">
          <Button variant="ghost" onClick={() => { if (window.confirm("Reset all Apex settings and recent searches on this device?")) { localStorage.clear(); location.reload(); } }}>Reset local data</Button></Row>
        <p className="text-[11px] text-muted">Apex isn’t endorsed by Riot Games and doesn’t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties.</p>
      </Card>
    ) },
  ];
  const columns = stacks(cards, useColumnCount());
  return (
    <div className="space-y-4">
      <div><h1 className="font-display text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted mt-1">Changes save automatically on this device.</p></div>
      {/* Explicit column stacks (U.2): the cards no longer re-balance when one grows. 1 / 2 / 3 columns at 1100 px / 1700 px. */}
      <div className="flex gap-4 items-start">
        {columns.map((col, i) => <div key={i} className="flex-1 min-w-0 space-y-4">{col.map((c) => <Fragment key={c.key}>{c.node}</Fragment>)}</div>)}
      </div>
    </div>
  );
}
