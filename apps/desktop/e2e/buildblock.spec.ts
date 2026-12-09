import { expect, test, collectErrors } from "./helpers";

const item = (id: number, name: string, games: number) => ({ id, name, games, wins: Math.round(games * 0.52), wpa: { wpa: 1.2, lo: -0.4, hi: 2.8, expected: 0.5 } });
const type = (id: string, label: string, games: number, wins: number) => ({
  id, label, games, wins, timelineGames: 400,
  starter: { items: [{ id: 1055, name: "Doran's Blade", count: 1 }, { id: 2003, name: "Health Potion", count: 2 }], games: 300, wins: 160 },
  order: { games: 120, wins: 66, slots: [{ id: 3078, name: "Trinity Force", kind: "legendary" }],
    steps: [3070, 3057, 3044, 3051, 3078, 1001, 3158, 3133, 1036, 3004, 1037, 2021, 1028, 3161].map((i, n) => ({ id: i, name: `Item ${i}`, count: 1, kind: n === 4 || n === 13 ? "item" : "component", slot: null, forId: null })) },
  items: { restSlots: 1, rest: [item(6694, "Serylda's Grudge", 900)], bootsOptions: [item(3008, "Gluttonous Greaves", 300)], situational: [3156, 3110, 3036, 3026, 3033, 2517, 3072, 3139, 3071, 6333, 3053, 3074].map((i, n) => item(i, `Item ${i}`, n < 8 ? 100 + n * 40 : 20 + n)) },
  spellPairs: [{ ids: [4, 14], games: 800, wins: 420 }],
  skillOrder: { max: ["Q", "E", "W"], levels: ["Q", "E", "W", "Q", "Q", "R", "Q", "E", "Q"], grid: "QEWQQRQEQEREEWWRWW".split(""), games: 380, wins: 200 },
  keystones: [], runePages: [{ primaryStyleId: 8000, subStyleId: 8300, perkIds: [8005, 9111, 9104, 8014, 8345, 8347, 5005, 5008, 5001], games: 500, wins: 270 }],
});

test("build block: types, both sort orders and the items of the chosen type", async ({ page }) => {
  const errors = collectErrors(page);
  await page.route("**/v1/champions/*/build*", async (r) => {
    const res = await r.fetch(), json = await res.json();
    json.blocks = { types: [type("bruiser", "Bruiser", 28280, 14000), type("ad", "AD", 5265, 2900)], order: { common: ["bruiser", "ad"], winrate: ["ad", "bruiser"] } };
    await r.fulfill({ response: res, json });
  });
  await page.goto("/#/champions/Ahri");
  const block = page.getByRole("region", { name: "Build block" }), types = block.getByRole("group", { name: "Build types" }).getByRole("listitem");
  await expect(types.first()).toContainText("Bruiser");
  await expect(block.getByRole("region", { name: "Build order" }).getByRole("listitem")).toHaveCount(14);
  await expect(block.getByRole("region", { name: "Situational" })).toBeVisible();
  const rare = block.getByRole("button", { name: "+4 rare" });
  await rare.click();
  await expect(block.getByRole("button", { name: "Hide rare" })).toBeVisible();
  await block.getByRole("button", { name: "Hide rare" }).click();
  await block.getByRole("button", { name: "Win rate" }).click();
  await expect(types.first()).toContainText("AD");
  await page.setViewportSize({ width: 1920, height: 1030 });
  await block.screenshot({ path: "test-results/block-wide.png" });
  await page.setViewportSize({ width: 1100, height: 900 });
  await block.screenshot({ path: "test-results/block-narrow.png" });
  expect(errors).toEqual([]);
});

test("setup page: the same block, and clicking a type or spell pair selects it", async ({ page }) => {
  const errors = collectErrors(page);
  await page.route("**/v1/champions/*/build*", async (r) => {
    const res = await r.fetch(), json = await res.json();
    json.blocks = { types: [type("bruiser", "Bruiser", 28280, 14000), type("ad", "AD", 5265, 2900)], order: { common: ["bruiser", "ad"], winrate: ["ad", "bruiser"] } };
    await r.fulfill({ response: res, json });
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/#/draft/setup/Ahri/TOP");
  const block = page.getByRole("region", { name: "Build block" }), ad = block.getByRole("button", { name: "AD build, 5265 games" });
  await expect(block.getByRole("button", { name: "Bruiser build, 28280 games" })).toHaveAttribute("aria-pressed", "true");
  await ad.click();
  await expect(ad).toHaveAttribute("aria-pressed", "true");
  await expect(block.getByRole("button", { name: /^Spell pair 1/ })).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: "test-results/block-setup.png" });
  expect(errors).toEqual([]);
});
