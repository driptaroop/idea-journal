import { expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

export async function checkTrash(browser, root) {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 920 },
    colorScheme: "dark",
    reducedMotion: "reduce",
    hasTouch: true,
  });
  const p = await context.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.setDefaultTimeout(5000);
  const button = (name, scope = p) =>
    scope.getByRole("button", { name, exact: true });
  const link = (name) => p.getByRole("link", { name, exact: true });
  const dialog = p.getByRole("dialog");
  async function capture(name) {
    await p.evaluate(() => document.fonts.ready);
    await expect(p.locator(".toast")).toBeHidden();
    expect(
      await p
        .locator(".journal-header nav a")
        .evaluateAll((links) => links.every((a) => a.offsetHeight <= 42)),
    ).toBe(true);
    await p.screenshot({
      path: "build/prototype/review/" + name + ".png",
      fullPage: true,
      animations: "disabled",
    });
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
    await p.goto(root + "ideas/ledger");
    await button("Implementation").click();
    await button("Add plan").click();
    await p.getByLabel("First release").fill("Log purchases in a local file.");
    await p.getByLabel("Technical approach").fill("Use Rust and SQLite.");
    await p.getByLabel("Next milestone").fill("Test the first release");
    await p.getByLabel("Target date").fill("2027-01-15");
    await p.getByLabel("Repository").fill("javascript:alert(1)");
    await button("Save implementation").click();
    await expect(p.getByRole("alert")).toBeVisible();
    await p.getByLabel("Repository").fill("https://example.org/ledger");
    await button("Save implementation").click();
    await expect(link("Repository")).toHaveAttribute(
      "href",
      "https://example.org/ledger",
    );
    await p.reload();
    await button("Implementation").click();
    await expect(p.locator(".implementation")).toContainText("Rust and SQLite");
    await button("Edit plan").click();
    await p
      .getByLabel("Success criteria")
      .fill("Record a purchase without a network connection.");
    await p
      .getByLabel("Dependencies and blockers")
      .fill("Decide on an export format.");
    await button("Save implementation").click();
    await expect(p.locator(".implementation time")).toHaveAttribute(
      "datetime",
      "2027-01-15",
    );
    await capture("implementation-dark");
    await p.setViewportSize({ width: 375, height: 812 });
    await capture("implementation-phone");
    await button("Edit plan").tap();
    await capture("plan-form-phone");
    await button("Cancel").tap();
    await p.setViewportSize({ width: 1366, height: 920 });
    await button("Overview").click();
    await button("Add finding").click();
    await p.getByLabel("Finding attachments").setInputFiles({
      name: "notes.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("one,two"),
    });
    await expect(dialog.locator(".finding-file")).toHaveCount(1);
    await button("Save finding").click();
    await expect(p.locator(".finding .finding-file")).toHaveCount(1);
    await button("Delete idea").click();
    await button("Cancel", dialog).click();
    await expect(p.locator(".detail")).toBeVisible();
    await button("Delete idea").click();
    await button("Move to Trash", dialog).click();
    await expect(p.locator(".feeditem")).toHaveCount(9);
    await expect(p.locator(".feed")).not.toContainText("Pocket ledger");
    await expect(
      p.locator("header").getByRole("link", { name: "Trash" }),
    ).toHaveCount(0);
    await link("Trash").click();
    await expect(p).toHaveURL(root + "trash");
    await p.reload();
    await expect(p.locator(".trash-page li")).toContainText("Pocket ledger");
    await capture("trash");
    await link("Home").click();
    await expect(p.locator(".legend")).toContainText("1 deleted");
    await expect(p.locator(".daily-detail")).toContainText(
      "3 edits, 1 deleted",
    );
    await capture("home-deletions");
    await p.goto(root + "ideas/ledger");
    await expect(p.locator("h1")).toHaveText("Idea unavailable");
    await button("Check Trash").click();
    await button("Restore").click();
    await expect(p.locator(".trash-page")).toContainText("Trash is empty");
    await p.goto(root + "ideas/ledger");
    await expect(p.locator(".finding .finding-file")).toHaveCount(1);
    const download = p.waitForEvent("download");
    await p
      .locator(".finding .finding-file")
      .getByRole("link", { name: /download/i })
      .first()
      .click();
    expect((await download).suggestedFilename()).toBe("notes.csv");
    await button("Implementation").click();
    await expect(p.locator(".implementation")).toContainText(
      "Test the first release",
    );
    await p.getByRole("button", { name: /^To-do/ }).click();
    await expect(p.locator(".checklist li")).toHaveCount(3);
    await p.setViewportSize({ width: 375, height: 812 });
    await button("Delete idea").tap();
    await button("Move to Trash", dialog).tap();
    await link("Trash").tap();
    await capture("trash-phone");
    await button("Delete permanently").tap();
    await button("Cancel", dialog).tap();
    await button("Delete permanently").tap();
    await button("Delete permanently", dialog).tap();
    await p.reload();
    await expect(p.locator(".trash-page li")).toHaveCount(0);
    await link("Home").click();
    await expect(p.locator(".legend")).toContainText("2 deleted");
    await expect(p.locator(".daily-detail")).toContainText(
      "3 edits, 2 deleted",
    );
    await expect(p.locator(".home-page")).not.toContainText("Pocket ledger");
    expect(errors).toEqual([]);
    console.log(
      "Passed implementation plans, Trash, file restoration and activity checks",
    );
  } finally {
    await context.close();
  }
}
