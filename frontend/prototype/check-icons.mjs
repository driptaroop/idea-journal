import { expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

export async function checkIcons(browser, root) {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const p = await context.newPage();
  p.setDefaultTimeout(6000);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const picker = p.locator(".icon-trigger");
  const search = p.getByRole("searchbox", { name: "Find an icon" });
  const icon = (name) =>
    p.locator(".icon-grid").getByRole("button", { name, exact: true });
  const dialog = p.getByRole("dialog");
  const checkIcon = async (container, name) => {
    const tile = p
      .locator(container)
      .locator('[data-icon="' + name + '"]')
      .first();
    await expect(tile).toBeVisible();
  };
  async function review(name) {
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({
      path: "build/prototype/review/" + name + ".png",
      animations: "disabled",
    });
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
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
    for (const section of [
      ".home-catch",
      ".due",
      ".remember",
      ".active-ideas",
      ".recent",
    ]) {
      await expect(p.locator(section + " .glyph").first()).toBeVisible();
    }
    await button("New idea").click();
    const contract = (
      await (await context.request.get(root + "api/openapi.json")).json()
    ).components.schemas;
    for (const model of [
      "NewIdea",
      "EditIdea",
      "Idea",
      "IdeaSummary",
      "UpdateGroup",
    ]) {
      expect(contract[model].properties.icon.$ref).toBe(
        "#/components/schemas/IdeaIcon",
      );
    }
    await expect(picker).toHaveAttribute("aria-expanded", "false");
    await expect(picker).toContainText("Document");
    await dialog.getByLabel("Title", { exact: true }).fill("Orbit planner");
    await picker.press("Enter");
    await expect(search).toBeFocused();
    expect(
      await dialog
        .locator(".icon-grid button")
        .evaluateAll((nodes) => nodes.map((n) => n.value)),
    ).toEqual(contract.IdeaIcon.enum);
    await expect(icon("Document")).toHaveAttribute("aria-pressed", "true");
    await review("idea-icon-menu");
    await search.fill("unknown");
    await expect(dialog).toContainText("No matching icons");
    await search.press("Escape");
    await expect(picker).toBeFocused();
    await expect(search).toHaveCount(0);
    await picker.press("Enter");
    await search.fill("coff");
    await search.press("Enter");
    await expect(picker).toContainText("Coffee");
    await picker.press("Enter");
    await search.press("ArrowDown");
    await p.keyboard.press("ArrowRight");
    await expect(icon("Book")).toBeFocused();
    await icon("Rocket").click();
    await expect(search).toHaveCount(0);
    await review("idea-icon");
    await button("Close").click();
    await p.reload();
    await button("Resume capture").click();
    await expect(picker).toContainText("Rocket");
    await button("Save idea").click();
    await checkIcon(".recent button:first-of-type", "rocket");
    await p.goto(root + "browse");
    await checkIcon(".feeditem", "rocket");
    await p.locator(".feeditem").filter({ hasText: "Orbit planner" }).click();
    await checkIcon(".preview .report", "rocket");
    await p.getByRole("link", { name: "Open Orbit planner" }).click();
    await checkIcon(".detail .report", "rocket");
    await p.setViewportSize({ width: 375, height: 812 });
    await p.emulateMedia({ colorScheme: "dark" });
    await button("Edit idea").tap();
    await expect(picker).toContainText("Rocket");
    await picker.tap();
    await expect(icon("Rocket")).toHaveAttribute("aria-pressed", "true");
    await review("idea-icon-phone");
    await icon("Leaf").tap();
    await expect(picker).toContainText("Leaf");
    await button("Save changes").tap();
    await dialog.waitFor({ state: "hidden" });
    await p.reload();
    await checkIcon(".detail .report", "leaf");
    await button("Compare").tap();
    await checkIcon(".choice", "leaf");
    await dialog
      .locator(".choice")
      .filter({ hasText: "Orbit planner" })
      .locator("input")
      .check();
    await dialog
      .locator(".choice")
      .filter({ hasText: "Pocket ledger" })
      .locator("input")
      .check();
    await dialog.getByRole("button", { name: /^Compare/ }).tap();
    await checkIcon(".cells", "leaf");
    await p.goto(root);
    await checkIcon(".recent button:first-of-type", "leaf");
    await p.locator(".recent button").first().tap();
    await button("Delete idea").tap();
    await button("Move to Trash").tap();
    await p.getByRole("link", { name: "Trash" }).tap();
    await checkIcon(".trash-page li", "leaf");
    await button("Restore").tap();
    await p.getByRole("link", { name: "Browse", exact: true }).tap();
    await checkIcon(".feeditem", "leaf");
    console.log(
      "Passed icon catalog, draft, capture, edit, comparison and restoration checks",
    );
  } finally {
    await context.close();
  }
}
