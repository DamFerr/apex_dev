import { useState, type ReactNode } from "react";
import { SHARD_ICONS, SHARD_NAMES, SPELL_NAMES } from "@apex/lcu-core";
import { itemIconUrl, passiveIconUrl, runeIconUrl, spellIconUrl, useChampionAbilities, useDdVersion, useItemData, useRuneLookup, useSpellInfo, useSummonerSpells, type AbilityIcon, type AbilitySlot, type ItemInfo } from "../lib/ddragon";
import { GameText } from "./GameText";
import { CardBody, CardHead, CardStat, CardStats, HoverCard, useInCard } from "./HoverCard";

/**
 * One icon component for everything the game has a picture for: items, summoner spells, runes (and rune trees), stat shards and champion abilities.
 * Images come from Riot's Data Dragon CDN at runtime (never bundled, see docs/COMPLIANCE.md). The name is always the accessible name and the tooltip;
 * while the image loads a pulsing placeholder shows, and if the image or the lookup is unavailable (offline, unknown id) the name's initials show instead.
 * Items, abilities, runes and summoner spells also open a hover card with their description in the game's colours (`HoverCard`); `tooltip={false}` turns that off. Icons inside a card never open another.
 */
export type GameIconProps = { size?: number; round?: boolean; /** Hover card with the description (items, abilities, runes, spells). Default true. */ tooltip?: boolean; /** Small number badge, e.g. x2 for two potions. */ count?: number; className?: string } & (
  | { kind: "item"; id: number; /** Pass the name when you already have it (the backend sends it for builds); otherwise it is looked up in Data Dragon. */ name?: string }
  | { kind: "spell"; id: number }
  | { kind: "rune"; id: number }
  | { kind: "shard"; id: number }
  | { kind: "ability"; champion: string; slot: AbilitySlot; /** Show the key letter (Q, W, E, R) in the corner. Default true. */ keyBadge?: boolean });

const initials = (name: string) => name.split(/[\s']+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

interface BoxProps { url?: string; name: string; pending: boolean; size: number; round?: boolean; count?: number; badge?: ReactNode; className?: string; fallback?: string; /** A hover card shows the name, so no native tooltip. */ plain?: boolean }
/** The shared visual: placeholder while loading, image when ready, initials when there is no image. */
export function IconBox({ url, name, pending, size, round, count, badge, className = "", fallback, plain }: BoxProps) {
  // Status belongs to one url: when the url changes (version or lookup arrives) the new image starts in "loading" again.
  const [st, setSt] = useState<{ url?: string; status: "ready" | "failed" }>();
  const state: "loading" | "ready" | "failed" = st && st.url === url ? st.status : "loading", setState = (status: "ready" | "failed") => setSt({ url, status });
  const shape = round ? "rounded-full" : "rounded-md", box = { width: size, height: size };
  const showImg = !!url && state !== "failed";
  return (
    <span className={`relative inline-flex shrink-0 ${className}`} style={box} title={plain ? undefined : name}>
      {showImg
        ? <>
            {state === "loading" && <span aria-hidden className={`absolute inset-0 ${shape} bg-raised animate-pulse`} />}
            <img src={url} alt={name} width={size} height={size} loading="lazy" decoding="async" onLoad={() => setState("ready")} onError={() => setState("failed")}
              className={`${shape} bg-base/60 transition-opacity ${state === "ready" ? "opacity-100" : "opacity-0"}`} />
          </>
        : pending && !url
          ? <span role="img" aria-label={name} className={`block ${shape} bg-raised animate-pulse`} style={box} />
          : <span role="img" aria-label={name} className={`grid place-items-center ${shape} bg-raised border border-line/10 text-muted font-semibold leading-none`} style={{ ...box, fontSize: Math.max(9, Math.round(size / 3.2)) }}>{fallback ?? initials(name)}</span>}
      {badge}
      {count !== undefined && count > 1 && <span aria-hidden className="absolute -right-1 -bottom-1 rounded bg-base text-[10px] px-1 border border-line/20">×{count}</span>}
    </span>
  );
}

type Rest = Omit<BoxProps, "url" | "name" | "pending" | "plain">;
/** Price line and description of an item, like the game's shop. */
function ItemCard({ id, name, info }: { id: number; name: string; info: ItemInfo }) {
  return (<>
    <CardHead icon={<GameIcon kind="item" id={id} name={name} size={40} />} title={name} sub={info.gold ? `${info.gold.toLocaleString()} gold` : undefined} />
    <CardBody><GameText markup={info.description || info.plaintext} /></CardBody>
  </>);
}
function Item({ id, name, tip, ...rest }: { id: number; name?: string; tip: boolean } & Rest) {
  const v = useDdVersion(), items = useItemData(), info = items.data?.get(id);   // the list is shared and cached, so many icons cost one request
  const label = name ?? info?.name ?? `Item ${id}`, card = tip && info && (info.description || info.plaintext) ? <ItemCard id={id} name={label} info={info} /> : null;
  const icon = <IconBox {...rest} name={label} url={v.data ? itemIconUrl(v.data, id) : undefined} pending={v.isLoading} plain={!!card} />;
  return card ? <HoverCard card={card}>{icon}</HoverCard> : icon;
}
function Spell({ id, tip, ...rest }: { id: number; tip: boolean } & Rest) {
  const v = useDdVersion(), spells = useSummonerSpells(), sp = spells.data?.get(id), info = useSpellInfo().data?.get(id);
  const name = sp?.name ?? SPELL_NAMES[id] ?? `Spell ${id}`;
  const card = tip && sp && info ? <>
    <CardHead icon={<GameIcon kind="spell" id={id} size={40} />} title={name} />
    <CardBody><GameText markup={info.description} /></CardBody>
    {info.cooldown && <CardStats><CardStat label="Cooldown">{info.cooldown} s</CardStat></CardStats>}
  </> : null;
  const icon = <IconBox {...rest} name={name} url={v.data && sp ? spellIconUrl(v.data, sp.image) : undefined} pending={v.isLoading || spells.isLoading} plain={!!card} />;
  return card ? <HoverCard card={card}>{icon}</HoverCard> : icon;
}
function Rune({ id, tip, ...rest }: { id: number; tip: boolean } & Rest) {
  const runes = useRuneLookup(), r = runes.get(id), loading = useDdVersion().isLoading;
  const card = tip && r?.desc ? <><CardHead icon={<GameIcon kind="rune" id={id} size={36} />} title={r.name} /><CardBody><GameText markup={r.desc} /></CardBody></> : null;
  const icon = <IconBox {...rest} name={r?.name ?? `Rune ${id}`} url={r?.icon ? runeIconUrl(r.icon) : undefined} pending={loading && !r} fallback={r ? undefined : "?"} round plain={!!card} />;
  return card ? <HoverCard card={card}>{icon}</HoverCard> : icon;
}
function Shard({ id, tip: _tip, ...rest }: { id: number; tip: boolean } & Rest) {
  return <IconBox {...rest} name={SHARD_NAMES[id] ?? `Shard ${id}`} url={SHARD_ICONS[id] ? runeIconUrl(SHARD_ICONS[id]) : undefined} pending={false} round />;
}
/** Name, key, description, and cooldown, cost and range of an ability. */
function AbilityCard({ champion, slot, a }: { champion: string; slot: AbilitySlot; a: AbilityIcon }) {
  return (<>
    <CardHead icon={<GameIcon kind="ability" champion={champion} slot={slot} size={40} keyBadge={false} />} title={a.name} sub={slot === "P" ? "Passive" : slot} />
    <CardBody><GameText markup={a.desc} /></CardBody>
    {(a.cooldown || a.cost || a.range) && <CardStats><div className="flex flex-wrap gap-x-4 gap-y-1">
      {a.cooldown && <CardStat label="Cooldown">{a.cooldown} s</CardStat>}
      {a.cost && <CardStat label="Cost">{a.cost}</CardStat>}
      {a.range && <CardStat label="Range">{a.range}</CardStat>}
    </div></CardStats>}
  </>);
}
function Ability({ champion, slot, keyBadge = true, tip, ...rest }: { champion: string; slot: AbilitySlot; keyBadge?: boolean; tip: boolean } & Rest) {
  const v = useDdVersion(), ab = useChampionAbilities(champion), a = ab.data?.[slot];
  const label = a ? `${slot === "P" ? "Passive" : slot}: ${a.name}` : slot === "P" ? "Passive" : `Skill ${slot}`;
  const badge = keyBadge && slot !== "P" ? <span aria-hidden className="absolute -right-1 -bottom-1 rounded bg-base text-[10px] font-semibold px-1 border border-line/30 leading-4">{slot}</span> : undefined;
  const card = tip && a && (a.desc || a.cooldown || a.cost || a.range) ? <AbilityCard champion={champion} slot={slot} a={a} /> : null;
  const icon = <IconBox {...rest} name={label} fallback={slot} badge={badge} url={v.data && a ? (a.passive ? passiveIconUrl(v.data, a.image) : spellIconUrl(v.data, a.image)) : undefined} pending={v.isLoading || ab.isLoading} plain={!!card} />;
  return card ? <HoverCard card={card}>{icon}</HoverCard> : icon;
}

export function GameIcon(p: GameIconProps) {
  const { size = 36, round, count, className, tooltip = true } = p, tip = tooltip && !useInCard(), common = { size, count, className, round, tip };
  switch (p.kind) {
    case "item": return <Item id={p.id} name={p.name} {...common} />;
    case "spell": return <Spell id={p.id} {...common} />;
    case "rune": return <Rune id={p.id} {...common} />;
    case "shard": return <Shard id={p.id} {...common} />;
    case "ability": return <Ability champion={p.champion} slot={p.slot} keyBadge={p.keyBadge} {...common} />;
  }
}
