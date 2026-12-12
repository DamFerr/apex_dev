import { describe, expect, it } from "vitest";
import { parseMarkup, toneOf, type GNode } from "./GameText";

/** Visible text of a tree, with "|" for a line break. */
const text = (ns: GNode[]): string => ns.map((n) => typeof n === "string" ? n : n.tag === "br" ? "|" : text(n.kids)).join("");
const find = (ns: GNode[], tag: string): GNode[] => ns.flatMap((n) => typeof n === "string" ? [] : [...(n.tag === tag ? [n] : []), ...find(n.kids, tag)]);

const TEAR = "<mainText><stats><attention>240</attention> Mana</stats><br><br><passive>Manaflow</passive> (8s, max 4 charges)<br>Landing Abilities grants <scaleMana>3 max Mana</scaleMana> (doubled vs. champions), up to <scaleMana>360</scaleMana>.<br><br><passive>Helping Hand</passive><br>Attacks deal an additional <physicalDamage>5 physical damage</physicalDamage> to minions.</mainText><br>";

describe("parseMarkup", () => {
  it("is empty without text", () => {
    expect(parseMarkup(undefined)).toEqual([]);
    expect(parseMarkup("")).toEqual([]);
  });
  it("reads an item description: stats, passives, coloured words, blank lines kept, trailing break dropped", () => {
    const t = parseMarkup(TEAR);
    expect(text(t)).toBe("240 Mana||Manaflow (8s, max 4 charges)|Landing Abilities grants 3 max Mana (doubled vs. champions), up to 360.||Helping Hand|Attacks deal an additional 5 physical damage to minions.");
    expect(find(t, "scalemana").map((n) => text([n]))).toEqual(["3 max Mana", "360"]);
    expect(find(t, "physicaldamage").map((n) => text([n]))).toEqual(["5 physical damage"]);
  });
  it("squeezes three or more line breaks to one blank line and trims the edges", () => {
    expect(text(parseMarkup("<br>a<br><br><br><br>b<br>"))).toBe("a||b");
  });
  it("keeps nesting and tolerates unclosed and stray closing tags", () => {
    expect(text(parseMarkup("a <b>bold <i>both</b> after</i> end"))).toBe("a bold both after end");
    expect(text(parseMarkup("x</passive> y <scaleAD>z"))).toBe("x y z");
  });
  it("decodes entities and keeps markup-looking text as text", () => {
    expect(text(parseMarkup("15&nbsp;-&nbsp;160 &amp; more &#8211; a &lt;b&gt;x&lt;/b&gt;"))).toBe("15 - 160 & more – a <b>x</b>");
    expect(parseMarkup("a &lt;b&gt;x")).toEqual(["a <b>x"]);
  });
  it("reads tag attributes with either quote, and a tag attribute containing >", () => {
    const f = find(parseMarkup("<font color='#48C4B7'>adaptive</font> <font color=\"#ff0000\" x=\"a>b\">red</font>"), "font");
    expect(f.map((n) => (n as { attrs: Record<string, string> }).attrs.color)).toEqual(["#48C4B7", "#ff0000"]);
  });
  it("does not treat a lone < as a tag", () => {
    expect(text(parseMarkup("less than 5 < 6 and > 4"))).toBe("less than 5 < 6 and > 4");
  });
});

describe("toneOf", () => {
  it("knows the game's damage, mana and health colours, whatever the tag's case was", () => {
    expect(toneOf("physicaldamage")).toBeDefined();
    expect(toneOf("scalemana")).toBeDefined();
    expect(toneOf("scalehealth")).toBe(toneOf("healing"));
    expect(toneOf("scalead")).not.toBe(toneOf("scalemana"));
  });
  it("leaves unknown and bold-only tags uncoloured", () => {
    expect(toneOf("passive")).toBeUndefined();
    expect(toneOf("mainText")).toBeUndefined();
  });
  it("takes a font colour only when it is a plain #rrggbb value", () => {
    expect(toneOf("font", { color: "#48C4B7" })).toBe("#48C4B7");
    expect(toneOf("font", { color: "red; background:url(x)" })).toBeUndefined();
    expect(toneOf("font", { color: "#fff" })).toBeUndefined();
    expect(toneOf("font")).toBeUndefined();
  });
});
