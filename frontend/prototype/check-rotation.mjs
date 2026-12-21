import { expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

export async function checkRotation(browser, root) {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const due = page.locator(".due"),
    memory = page.locator(".remember");
  const button = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true });
  const titles = () => page.locator(".spotlight strong").allTextContents();
  async function shot(name, locator) {
    const path = "build/prototype/review/" + name + ".png";
    await locator.screenshot({ path, animations: "disabled" });
  }
  try {
    await page.clock.install();
    await page.goto(root);
    await expect(due).toBeVisible();
    await expect(page.getByRole("contentinfo")).toContainText(
      "Data stays in this browser",
    );
    await button("Keyboard shortcuts").click();
    await expect(page.getByRole("dialog")).toContainText("Capture a new idea");
    await page.keyboard.press("Escape");
    await expect(page.locator(".cycle")).toHaveCount(2);
    await page.mouse.move(1, 1);
    await expect(due).toContainText("of 3");
    await expect(memory).toContainText("of 3");
    await page.evaluate(() => document.fonts.ready);
    await shot("home-rotation", page.locator(".home-column").last());
    await shot("app-footer", page.getByRole("contentinfo"));
    const seen = [await titles()];
    for (let i = 0; i < 3; i++) {
      await page.clock.runFor(12000);
      seen.push(await titles());
    }
    expect(
      seen
        .slice(0, 3)
        .map((pair) => pair[0])
        .sort(),
    ).toEqual(["Build timer", "Quiet hours", "Trail notes"]);
    expect(
      seen
        .slice(0, 3)
        .map((pair) => pair[1])
        .sort(),
    ).toEqual(["Highlight slow tests", "Pantry scan", "Reading queue"]);
    for (const n of [0, 1]) {
      expect(new Set(seen.map((pair) => pair[n])).size).toBe(3);
      expect(seen[3][n]).toBe(seen[0][n]);
    }
    await button("Pause rotation", due).click();
    await page.clock.runFor(12000);
    expect(await titles()).toEqual([seen[0][0], seen[1][1]]);
    await button("Next idea", due).click();
    expect(await titles()).toEqual(seen[1]);
    await button("Previous idea", due).click();
    await button("Resume rotation", due).click();
    await memory.locator(".spotlight").focus();
    await page.clock.runFor(12000);
    expect(await titles()).toEqual(seen[1]);
    await page.getByLabel("Inactivity period").selectOption("60");
    await expect(memory).toContainText("No open ideas");
    await expect(memory.locator(".cycle")).toHaveCount(0);
    await page.getByLabel("Inactivity period").selectOption("30");
    await page.emulateMedia({ colorScheme: "dark" });
    for (const width of [820, 375, 320]) {
      await page.setViewportSize({ width, height: 812 });
      expect(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      ).toBe(true);
      await shot("reminder-" + width, memory);
      if (width === 375)
        await shot("footer-phone", page.getByRole("contentinfo"));
    }
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      violations.map((v) => [
        v.id,
        v.nodes[0].target,
        v.nodes[0].failureSummary,
      ]),
    ).toEqual([]);
    await button("All 3 reviews").click();
    await expect(page.locator(".feeditem")).toHaveCount(3);
    console.log(
      "Passed footer, widget rotation, pause, coverage and review navigation checks",
    );
  } finally {
    await context.close();
  }
}
