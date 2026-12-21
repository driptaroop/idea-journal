import { expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

export async function checkHome(browser, root) {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 1366, height: 900 },
    reducedMotion: "reduce",
    colorScheme: "light",
  });
  const p = await context.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.setDefaultTimeout(7500);
  const button = (name, container = p) =>
    container.getByRole("button", { name, exact: true });
  const tab = (name) => p.getByRole("link", { name, exact: true });
  const theme = p.getByLabel("Theme", { exact: true });
  const bg = () =>
    p
      .locator("body")
      .evaluate((node) => getComputedStyle(node).backgroundColor);
  const dialog = p.getByRole("dialog");
  async function audit() {
    expect(
      await p.evaluate(() => document.body.scrollWidth <= innerWidth),
    ).toBe(true);
    const { violations } = await new AxeBuilder({ page: p })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      violations.map((v) => [
        v.id,
        v.nodes[0].target,
        v.nodes[0].failureSummary,
      ]),
    ).toEqual([]);
  }
  try {
    await p.goto(root);
    await expect(p).toHaveTitle("Home · Idea Journal");
    await expect(tab("Trash")).toHaveCount(0);
    const logo = button("Idea Journal").locator("img");
    await expect
      .poll(() => logo.evaluate((img) => img.currentSrc))
      .toContain("horizontal-reverse.svg");
    await expect(tab("Home")).toHaveAttribute("aria-current", "page");
    await expect(p.locator(".home-catch")).toContainText(
      "4 new edits across 3 ideas",
    );
    await expect(p.locator(".active-ideas button").first()).toContainText(
      "Pocket ledger",
    );
    await expect(p.locator(".remember .cycle")).toContainText("of 3");
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({
      path: "build/prototype/review/home.png",
      fullPage: true,
    });
    await audit();
    const light = await bg();
    await expect(theme).toHaveValue("system");
    await p.emulateMedia({ colorScheme: "dark" });
    await expect.poll(bg).not.toBe(light);
    const dark = await bg();
    await theme.selectOption("light");
    await expect.poll(bg).toBe(light);
    await p.emulateMedia({ colorScheme: "light" });
    await theme.selectOption("dark");
    await p.getByLabel("Inactivity period").selectOption("60");
    await p.reload();
    await expect(theme).toHaveValue("dark");
    await expect.poll(bg).toBe(dark);
    await expect(p.locator(".remember")).toContainText("No open ideas");
    await p.getByLabel("Inactivity period").selectOption("30");
    await p.setViewportSize({ width: 375, height: 812 });
    await audit();
    await p.screenshot({
      path: "build/prototype/review/home-dark-phone.png",
      fullPage: true,
    });
    await p.locator(".home-item").first().click();
    await expect(p).toHaveURL(root + "ideas/timer");
    await audit();
    await button("Home").click();
    await expect(p.locator(".home-catch")).toContainText(
      "3 new edits across 2 ideas",
    );
    await expect(p.locator(".due")).toContainText("All 3 reviews");
    await tab("About").click();
    await expect(p).toHaveURL(root + "about");
    await expect(p.locator("h1")).toHaveText("About Idea Journal");
    await expect(p.locator("kbd").first()).toBeVisible();
    await audit();
    await p.goBack();
    await button("View changes").click();
    await expect(p).toHaveURL(root + "browse?view=changes");
    await audit();
    await expect
      .poll(() => logo.evaluate((img) => img.currentSrc))
      .toContain("symbol-reverse.svg");
    await expect(tab("Trash")).toHaveAttribute("href", "/trash");
    await p.getByRole("button", { name: "Alex Morgan account" }).tap();
    await expect(
      p.getByRole("menuitem", { name: "API reference" }),
    ).toHaveAttribute("href", "/api/");
    await p.getByRole("menuitem", { name: "Prototype tools" }).tap();
    await expect(dialog).toContainText("Prototype tools");
    await button("Close", dialog).tap();
    await button("Library").tap();
    const trigger = p.locator('[aria-controls="filter-panel"]');
    const panel = p.locator("#filter-panel");
    await trigger.tap();
    await expect(panel).toHaveCSS("opacity", "1");
    await expect(p.getByRole("dialog")).toHaveCount(0);
    await audit();
    await p.screenshot({
      path: "build/prototype/review/library-filters-phone.png",
    });
    await panel.locator(".include").filter({ hasText: "open source" }).tap();
    await button("Show 1 idea").tap();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(p.locator(".feeditem b")).toHaveText(["Log scrubber"]);
    await button("Changes").tap();
    const picks = p.locator(".feed .pick input");
    await picks.first().check();
    await button("Clear comparison").click();
    await expect(picks.first()).not.toBeChecked();
    await expect(p.locator(".shelf")).toBeHidden();
    await picks.first().check();
    await picks.nth(1).check();
    await button("Compare (2)", p.locator(".shelf")).click();
    await expect(p.locator(".comparison")).toBeVisible();
    await audit();
    await button("Choose ideas").click();
    await dialog.locator("input:checked").first().uncheck();
    await button("Clear comparison", dialog).click();
    await expect(p.locator(".reader")).toBeVisible();
    await expect(p.locator(".pick input:checked")).toHaveCount(0);
    await expect(p.locator(".shelf")).toBeHidden();
    await p.goto(root + "compare?id=logs&id=ledger");
    await button("Clear comparison").click();
    await expect(p.locator(".reader")).toBeVisible();
    await expect(p.locator(".shelf")).toBeHidden();
    await tab("Home").click();
    await p
      .locator(".shortcuts button")
      .filter({ hasText: "Favorites" })
      .click();
    await expect(p.locator(".feeditem")).toHaveCount(2);
    await expect(p).toHaveURL(root + "browse");
    expect(errors).toEqual([]);
    console.log(
      "Passed Home, theme, comparison reset and dark mode accessibility checks",
    );
  } finally {
    await context.close();
  }
}
