import { Fragment, type CSSProperties, type ReactNode } from "react";

/**
 * League's own description text (Data Dragon items, runes, abilities) is markup: "<attention>240</attention> Mana", "<scaleMana>3 max Mana</scaleMana>",
 * "<physicalDamage>…", "<br>", "<font color='#48C4B7'>…". `GameText` draws it like the game does: stat numbers and passive names bold, damage types,
 * mana, health and so on in their colours. It is parsed into plain React elements and text, NEVER inserted as HTML, so nothing in the data can run.
 */
export type GNode = string | { tag: string; attrs: Record<string, string>; kids: GNode[] };

const VOID = new Set(["br", "hr", "img"]);
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (t: string) => t.replace(/&(#\d+|[a-z]+);/gi, (m, e: string) => e[0] === "#" ? String.fromCodePoint(Number(e.slice(1))) : (ENTITIES[e.toLowerCase()] ?? m));

const TAG_RE = /<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
const ATTR_RE = /([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** Removes blank edges and squeezes runs of line breaks to one blank line, inside every tag too. */
function tidy(nodes: GNode[]): GNode[] {
  const out: GNode[] = [], isBr = (n: GNode) => typeof n !== "string" && n.tag === "br";
  let run = 0;   // line breaks in a row
  for (const n of nodes) {
    run = isBr(n) ? run + 1 : 0;
    if (run > 2) continue;
    out.push(typeof n === "string" ? n : { ...n, kids: tidy(n.kids) });
  }
  const blank = (n: GNode) => typeof n === "string" ? !n.trim() : n.tag === "br";
  while (out.length && blank(out[0])) out.shift();
  while (out.length && blank(out[out.length - 1])) out.pop();
  return out;
}

/** Markup to a tree. Unclosed or stray closing tags are tolerated; text stays text (entities decoded). */
export function parseMarkup(src: string | undefined): GNode[] {
  if (!src) return [];
  const root: GNode[] = [], stack: { tag: string; attrs: Record<string, string>; kids: GNode[] }[] = [];
  const cur = () => stack.length ? stack[stack.length - 1].kids : root;
  let last = 0, m: RegExpExecArray | null;
  TAG_RE.lastIndex = 0;
  while ((m = TAG_RE.exec(src))) {
    if (m.index > last) cur().push(decode(src.slice(last, m.index)));
    last = TAG_RE.lastIndex;
    const tag = m[2].toLowerCase();
    if (m[1]) { const at = stack.map((s) => s.tag).lastIndexOf(tag); if (at >= 0) stack.length = at; continue; }
    const attrs: Record<string, string> = {};
    for (const a of m[3].matchAll(ATTR_RE)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? "";
    const node = { tag, attrs, kids: [] as GNode[] };
    cur().push(node);
    if (!VOID.has(tag) && !m[4]) stack.push(node);
  }
  if (last < src.length) cur().push(decode(src.slice(last)));
  return tidy(root);
}

/** The game's colours per tag (lower case). Tags not listed here (and not bold) draw as plain text. */
const TONE: Record<string, string> = {
  scalead: "#ff9142", physicaldamage: "#ff9142", onhit: "#ff9142",
  scaleap: "#8fa6ff", magicdamage: "#8fa6ff",
  scalemana: "#3aa8ff",
  scalehealth: "#4fd37a", healing: "#4fd37a",
  scalearmor: "#f2c14e", scalemr: "#b894ff",
  scalelevel: "#c4cfee", shield: "#7fdcff", speed: "#d8e86a", status: "#c58bff",
  keywordmajor: "#e8b75a", keywordname: "#e8b75a", keywordstealth: "#e8b75a", ornnbonus: "#e8b75a", unique: "#e8b75a",
  raritylegendary: "#e8b75a", raritymythic: "#e8b75a", raritygeneric: "#e8b75a",
  buffedstat: "#4fd37a", nerfedstat: "#ff6b81",
};
const BOLD = new Set(["attention", "passive", "active", "b", "strong"]);
const HEX = /^#[0-9a-f]{6}$/i;

/** The text colour of a tag, or undefined. A `font color` counts only when it is a plain #rrggbb value. */
export function toneOf(tag: string, attrs: Record<string, string> = {}): string | undefined {
  if (tag === "font") return HEX.test(attrs.color ?? "") ? attrs.color : undefined;
  return TONE[tag];
}
/** Mixed a little with the theme's text colour, so the same colour stays readable on the dark and the light theme. */
const tint = (hex: string): CSSProperties => ({ color: `color-mix(in srgb, ${hex} 72%, rgb(var(--text)))` });

function draw(nodes: GNode[], path = ""): ReactNode {
  return nodes.map((n, i) => {
    const key = `${path}${i}`;
    if (typeof n === "string") return <Fragment key={key}>{n}</Fragment>;
    const kids = draw(n.kids, `${key}.`);
    switch (n.tag) {
      case "br": return <br key={key} />;
      case "hr": return <span key={key} className="block my-1.5 border-t border-line/10" />;
      case "li": return <span key={key} className="block" style={{ paddingLeft: 12, textIndent: -12 }}>•&nbsp;{kids}</span>;
      case "stats": return <span key={key} className="text-muted">{kids}</span>;
      case "i": case "flavortext": return <em key={key} className="text-muted">{kids}</em>;
      case "rules": return <span key={key} className="text-muted text-[12px]">{kids}</span>;
    }
    const tone = toneOf(n.tag, n.attrs), bold = BOLD.has(n.tag);
    if (!tone && !bold) return <Fragment key={key}>{kids}</Fragment>;
    return <span key={key} className={bold ? "font-semibold text-text" : undefined} style={tone ? tint(tone) : undefined}>{kids}</span>;
  });
}

/** One description, drawn the League way. Renders nothing for empty text. */
export function GameText({ markup, className = "" }: { markup: string | undefined; className?: string }) {
  const nodes = parseMarkup(markup);
  return nodes.length ? <div className={`text-[13px] leading-[1.5] text-text/80 ${className}`}>{draw(nodes)}</div> : null;
}
