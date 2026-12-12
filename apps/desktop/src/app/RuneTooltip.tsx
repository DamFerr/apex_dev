import type { ReactNode } from "react";
import { GameIcon } from "../components/GameIcon";
import { GameText } from "../components/GameText";
import { CardBody, CardHead, CardStat, CardStats, HoverCard } from "../components/HoverCard";
import { LowChip, pct, wrClass } from "../components/StatRows";
import type { RuneTipData } from "./runeTip";

/** What the tooltip of one rune or shard shows. `desc` is Data Dragon's markup (shards have none), `data` the collected numbers (null on old backends). */
export interface RuneCard { id: number; kind: "rune" | "shard"; name: string; desc?: string; data: RuneTipData | null }

/** Pick rates under 1% need a second decimal to say anything ("0.01%"). */
const pr = (x: number) => pct(x, x < 0.01 ? 2 : 1);

function Card({ card }: { card: RuneCard }) {
  const d = card.data;
  return (<>
    <CardHead icon={<GameIcon kind={card.kind} id={card.id} size={36} />} title={card.name} />
    <CardBody>{card.desc && <GameText markup={card.desc} />}</CardBody>
    {d && <CardStats>
      {d.kind === "unpicked"
        ? <div className="text-xs text-muted">Not picked in any of the {d.total.toLocaleString()} games with a full rune page</div>
        : <>
            <div className="flex items-center justify-between gap-3">
              <CardStat label="WR"><span className={wrClass(d.wr)}>{pct(d.wr)}</span></CardStat>
              <CardStat label="Games">{d.games.toLocaleString()}</CardStat>
              <CardStat label="PR">{pr(d.pickRate)}</CardStat>
            </div>
            <div className="mt-1 flex items-center text-[11px] text-muted tabular-nums">Raw {pct(d.raw)} · 95% range {pct(d.lo, 0)}–{pct(d.hi, 0)}{d.low && <LowChip />}</div>
          </>}
    </CardStats>}
  </>);
}

/** Tooltip of a rune or shard in a rune page: icon and name, the description in the game's colours, and the collected win rate (shrunk, raw rate and 95% range in small print), games and pick rate. */
export function RuneTooltip({ card, children }: { card: RuneCard; children: ReactNode }) {
  return <HoverCard card={<Card card={card} />}>{children}</HoverCard>;
}
