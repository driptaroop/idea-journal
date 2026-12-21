import { expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

export async function checkResearch(browser, root) {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 940 },
    hasTouch: true,
  });
  const p = await context.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.setDefaultTimeout(4500);
  const button = (name) =>
    p.getByRole("button", { name, exact: typeof name === "string" });
  const capture = async (name) => {
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({
      path: "build/prototype/review/" + name + ".png",
      fullPage: name !== "inline-filters",
      animations: "disabled",
    });
    expect(
      await p.evaluate(() => document.body.scrollWidth <= innerWidth),
    ).toBe(true);
  };
  const audit = async () => {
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
  };
  try {
    await p.goto(root);
    const days = p.locator(".daily-plot button");
    await expect(days).toHaveCount(7);
    const period = p.getByLabel("Activity period", { exact: true });
    await period.selectOption("14");
    await expect(days).toHaveCount(14);
    await days.first().click();
    await p.keyboard.press("ArrowRight");
    await expect(days.nth(1)).toBeFocused();
    await expect(days.nth(1)).toHaveAttribute("aria-pressed", "true");
    await audit();
    await p
      .locator(".distribution button")
      .filter({ hasText: "Exploring" })
      .click();
    await expect(p.locator(".feeditem b")).toHaveText(["Pocket ledger"]);
    const filters = p.locator('[aria-controls="filter-panel"]');
    const panel = p.locator("#filter-panel");
    await p.evaluate(() => {
      window.panels = [];
      document.addEventListener("transitionrun", (e) => {
        if (e.target.matches(".inline-panel"))
          window.panels.push(e.target.id + " " + e.propertyName);
      });
    });
    await filters.click();
    await expect
      .poll(() => p.evaluate(() => window.panels))
      .toContain("filter-panel height");
    await expect(p.locator("#browse-panel")).toHaveCount(0);
    await expect(panel).toBeVisible();
    await expect(p.getByRole("dialog")).toHaveCount(0);
    await expect(panel.getByLabel("Status")).toHaveValue("Exploring");
    await button("Reset").click();
    await panel.locator(".include").filter({ hasText: "Rust" }).click();
    await panel.locator(".exclude").filter({ hasText: "open source" }).click();
    await expect(button("Show 2 ideas")).toBeVisible();
    await expect(panel).toHaveCSS("opacity", "1");
    await capture("inline-filters");
    await audit();
    await p.keyboard.press("Escape");
    await expect(filters).toBeFocused();
    await expect(panel).toBeHidden();
    await filters.press("Enter");
    await expect(panel).toHaveCSS("transition-duration", "0s");
    await button("Show 2 ideas").click();
    await expect(panel).toBeHidden();
    await expect(p.locator(".feeditem b")).toHaveCount(2);
    await p.goto(root + "ideas/ledger");
    await button(/^Research/).click();
    await expect(p.locator(".finding .assessment")).toHaveText([
      "Supports",
      "Contradicts",
    ]);
    await capture("research");
    await audit();
    const todo = button(/^To-do/);
    await todo.click();
    const add = p.getByLabel("New research task");
    await add.fill("   ");
    await expect(button("Add")).toBeDisabled();
    await add.fill("Read survey");
    await add.press("Enter");
    await expect(todo).toContainText("3");
    await button("Edit task Read survey").click();
    await p
      .getByLabel("Edit task", { exact: true })
      .fill("Read survey replies");
    await button("Save task").click();
    const task = p.getByRole("checkbox", { name: "Read survey replies" });
    await task.press("Space");
    await expect(task).toBeFocused();
    await expect(task).toBeChecked();
    await expect(todo).toContainText("2");
    await capture("research-tasks");
    await audit();
    await p.reload();
    await todo.click();
    await expect(task).toBeChecked();
    await p.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await p.setViewportSize({ width: 375, height: 812 });
    await task.uncheck();
    await capture("research-tasks-phone");
    await audit();
    await button("Remove task Read survey replies").tap();
    await expect(button("Keep task")).toBeFocused();
    await p.keyboard.press("Escape");
    await expect(task).toBeVisible();
    await button("Remove task Read survey replies").tap();
    await button("Remove").tap();
    await expect(task).toHaveCount(0);
    await button("History").tap();
    await expect(p.locator(".history")).toContainText(
      "Completed research task",
    );
    await button(/^Research/).tap();
    await capture("research-phone");
    await p.goto(root + "browse");
    await filters.tap();
    await expect(panel).toHaveCSS("transition-property", "opacity");
    await panel.getByLabel("Status").selectOption("Exploring");
    await expect(panel).toHaveCSS("opacity", "1");
    await capture("inline-filters-phone");
    await audit();
    await button("Show 1 idea").tap();
    await expect(panel).toBeHidden();
    await p.goto(root);
    await expect(p.locator(".legend")).toContainText("9 edits");
    await period.selectOption("14");
    await days.last().tap();
    await expect(p.locator(".daily-detail")).toContainText("5 edits");
    await capture("activity-phone");
    await button("New idea").tap();
    await p.getByRole("dialog").getByLabel("Title").fill("Test capture");
    await button("Save idea").tap();
    await expect(p.getByRole("dialog")).toHaveCount(0);
    await days.last().tap();
    await expect(p.locator(".daily-detail")).toContainText(
      "1 created, 5 edits",
    );
    await audit();
    expect(errors).toEqual([]);
    console.log(
      "Passed charts, inline filters, motion, findings and research checklist checks",
    );
  } finally {
    await context.close();
  }
}
