import { expect, test } from "./helpers";


test("theme and reduce-motion apply and persist across reloads", async ({ page }) => {
  await page.goto("/#/settings");
  await page.getByRole("button", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Colorblind-safe" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "colorblind");
  await page.getByRole("switch", { name: "Reduce motion" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "true");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "colorblind");
  await expect(page.getByRole("switch", { name: "Reduce motion" })).toHaveAttribute("aria-checked", "true");
});

test("the Flash key setting defaults to F and persists across reloads", async ({ page }) => {
  await page.goto("/#/settings");
  const group = page.getByRole("group", { name: "Flash key" });
  await expect(group.getByRole("button", { name: "F (right)" })).toHaveAttribute("aria-pressed", "true");
  await group.getByRole("button", { name: "D (left)" }).click();
  await page.reload();
  await expect(page.getByRole("group", { name: "Flash key" }).getByRole("button", { name: "D (left)" })).toHaveAttribute("aria-pressed", "true");
});

test("the compact-mode hotkey can be re-bound", async ({ page }) => {
  await page.goto("/#/settings");
  await page.getByRole("button", { name: "Ctrl+Shift+M" }).click();
  await page.keyboard.press("Control+Shift+L");
  await expect(page.getByRole("button", { name: "Ctrl+Shift+L" })).toBeVisible();
});

test("only finished settings are shown", async ({ page }) => {
  await page.goto("/#/settings");
  await expect(page.getByRole("heading", { name: "Appearance" })).toBeVisible();
  // The overlay settings came back in overlay v1 (their own test is below), so only the still-unbuilt ones must stay hidden.
  for (const gone of ["Language", "Telemetry"]) await expect(page.getByText(gone)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "In-game overlay" })).toBeVisible();
});

test("your account is shown, not typed", async ({ page }) => {
  await page.goto("/#/settings");
  await expect(page.getByLabel("Your Riot ID")).toHaveCount(0);
  await expect(page.getByText("Test Player#EUW")).toBeVisible();
});

test.describe("first run", () => {
  test.use({ opts: { riotId: "" } });
  test("without a detected account Home says so and Settings has no input", async ({ page }) => {
    await page.goto("/#/");
    await expect(page.getByText("No account detected").first()).toBeVisible();
    await expect(page.getByLabel("Your Riot ID")).toHaveCount(0);
  });
});

test("Settings can test the backend connection", async ({ page }) => {
  await page.goto("/#/settings");
  await page.getByRole("button", { name: "Advanced" }).click();
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText("Local backend is running and has an API key")).toBeVisible();
});

test("the collector is shown, covers everything, and can be paused and resumed", async ({ page }) => {
  await page.goto("/#/settings");
  await page.getByRole("button", { name: "Advanced" }).click();
  await expect(page.getByText(/Paused · 60 games/)).toBeVisible();
  await expect(page.getByText(/ladders 0\/4/)).toBeVisible();
  await page.getByRole("button", { name: "Resume collector" }).click();
  await expect(page.getByText(/Collecting · 60 games/)).toBeVisible();
  await page.getByRole("button", { name: "Pause collector" }).click();
  await expect(page.getByText(/Paused · 60 games/)).toBeVisible();
});

test("overlay settings: off by default, opacity and position persist, preview needs the desktop app", async ({ page }) => {
  await page.goto("/#/settings");
  const card = page.getByRole("region", { name: "In-game overlay" });
  await expect(card.getByRole("switch", { name: "Show overlay during games" })).toHaveAttribute("aria-checked", "false");
  await expect(card.getByText(/Needs the desktop app/)).toBeVisible();      // the browser preview has no overlay window
  await expect(card.getByRole("button", { name: "Show preview" })).toBeDisabled();
  await expect(card.getByRole("group", { name: "Overlay position" }).getByRole("button", { name: "Top left" })).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByRole("button", { name: "Reset position" })).toBeDisabled();   // nothing dragged yet
  await card.getByRole("group", { name: "Overlay position" }).getByRole("button", { name: "Bottom right" }).click();
  await card.getByRole("switch", { name: "Show overlay during games" }).click();
  await card.getByLabel("Overlay opacity").fill("0.6");
  await page.reload();
  const again = page.getByRole("region", { name: "In-game overlay" });
  await expect(again.getByRole("switch", { name: "Show overlay during games" })).toHaveAttribute("aria-checked", "true");
  await expect(again.getByRole("group", { name: "Overlay position" }).getByRole("button", { name: "Bottom right" })).toHaveAttribute("aria-pressed", "true");
  await expect(again.getByText("60%")).toBeVisible();
});

test("refresh my rank after each game: on by default, can be switched off and stays off after a reload", async ({ page }) => {
  await page.goto("/#/settings");
  const sw = page.getByRole("region", { name: "Data" }).getByRole("switch", { name: "Refresh my rank after each game" });
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await sw.click(); await expect(sw).toHaveAttribute("aria-checked", "false");
  await page.reload(); await expect(page.getByRole("region", { name: "Data" }).getByRole("switch", { name: "Refresh my rank after each game" })).toHaveAttribute("aria-checked", "false");
});

// T.2: the Draft checkboxes live in Settings > Draft; the Draft page only keeps the gear that leads there.
test("Settings has a Draft card with the draft options, saved across reloads", async ({ page }) => {
  await page.goto("/#/settings?section=draft");
  const card = page.locator("#settings-draft");
  await expect(card).toBeVisible();
  for (const name of ["My champion pool", "Only pickable", "Ignore win rates", "Hovered champions", "Set spells", "Item sets", "Auto-import"]) await expect(card.getByRole("switch", { name })).toBeVisible();
  await expect(card.getByRole("switch", { name: "My champion pool" })).toBeChecked();                 // defaults: on ...
  await expect(card.getByRole("switch", { name: "Ignore win rates" })).not.toBeChecked();             // ... except win-rate ignoring and hovers
  await card.getByRole("switch", { name: "Only pickable" }).click();
  await page.reload();
  await expect(page.locator("#settings-draft").getByRole("switch", { name: "Only pickable" })).not.toBeChecked();   // remembered
});

// U.2: opening Advanced grows the Data card only; no card may jump to another column (CSS columns used to re-balance).
test("opening Advanced does not move any card to another column", async ({ page }) => {
  await page.goto("/#/settings");
  const titles = ["Appearance", "Champ select", "In-game overlay", "League client", "Data", "Draft", "Hotkeys", "Privacy"];
  const lefts = async () => Promise.all(titles.map(async (t) => (await page.getByRole("region", { name: t, exact: true }).first().boundingBox())?.x ?? null));
  const before = await lefts();
  await page.getByRole("button", { name: "Advanced" }).click();
  await expect(page.getByLabel("Backend address")).toBeVisible();
  // A scrollbar can appear once the page grows and re-centres the columns by a pixel or two; a card that changed column moves by hundreds.
  const sameColumns = (a: (number | null)[]) => a.forEach((x, i) => expect(Math.abs((x ?? NaN) - (before[i] ?? NaN))).toBeLessThan(5));
  sameColumns(await lefts());
  await page.getByRole("button", { name: "Hide advanced" }).click();
  await expect(page.getByLabel("Backend address")).toBeHidden();
  sameColumns(await lefts());
});
