import { expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

export async function checkReviews(browser, root) {
  const context = await browser.newContext({
    timezoneId: "America/Los_Angeles",
    viewport: { width: 1366, height: 900 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const date = page.getByLabel("Review date", { exact: true });
  const dialog = page.getByRole("dialog");
  const save = async () => {
    await button("Save changes").click();
    await expect(dialog).toHaveCount(0);
  };
  async function review(name) {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: "build/prototype/review/" + name + ".png",
      animations: "disabled",
    });
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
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
  }
  try {
    // At 23:59:30 in California, the UTC calendar is already a day ahead.
    await page.clock.install({ time: new Date("2027-01-15T07:59:30Z") });
    await page.goto(root + "ideas/pantry");
    await button("Edit idea").click();
    await expect(date).toHaveValue("");
    await button("Set review date to today").click();
    await expect(date).toHaveValue("2027-01-14");
    await date.fill("2027-01-15");
    await review("review-date");
    await button("Close").click();
    await page.reload();
    await button("Resume draft").click();
    await expect(date).toHaveValue("2027-01-15");
    await save();
    const label = page.locator(".review-due time");
    await expect(label).toHaveAttribute("datetime", "2027-01-15");
    await page.goto(root);
    await expect(button("All 3 reviews")).toBeVisible();
    await expect(page.locator(".remember .cycle")).toContainText("of 2");
    await page.clock.runFor(31000);
    await button("All 4 reviews").click();
    await expect(page.locator(".feeditem b")).toHaveText([
      "Build timer",
      "Trail notes",
      "Quiet hours",
      "Pantry scan",
    ]);
    await page.goto(root + "ideas/pantry");
    await expect(label).toHaveText("Review today");
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ colorScheme: "dark" });
    await button("Edit idea").tap();
    await expect(date).toHaveValue("2027-01-15");
    await date.fill("2027-01-10");
    await review("review-date-phone");
    await save();
    await expect(label).toContainText("Overdue");
    await button("Edit idea").tap();
    await button("Clear review date").tap();
    await expect(date).toHaveValue("");
    await save();
    await expect(label).toHaveCount(0);
    await page.goto(root);
    await expect(button("All 3 reviews")).toBeVisible();
    await expect(page.locator(".remember .cycle")).toContainText("of 3");

    // Re-open an older sample library, including an edited record, a draft and archived counts.
    await page.evaluate(() => {
      const records = JSON.parse(
        localStorage.getItem("idea-journal-m0-ideas"),
      ).records.slice(0, 5);
      records[0].title = "My private notes";
      records[2].review = "Today";
      localStorage.setItem(
        "idea-journal-m0-ideas",
        JSON.stringify({
          records,
          archive: { past: { created: 1, edited: 0, deleted: 1 } },
        }),
      );
      localStorage.setItem(
        "idea-journal-m0-draft",
        JSON.stringify({
          type: "idea",
          base: records[2],
          value: { ...records[2], title: "Work in progress" },
        }),
      );
    });
    await page.reload();
    await expect(button("All 3 reviews")).toBeVisible();
    await button("Resume draft").tap();
    await expect(date).toHaveValue("2027-01-15");
    await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue(
      "Work in progress",
    );
    await button("Close").tap();
    await page.reload();
    await expect(page.locator(".home-page")).toBeVisible();
    const upgraded = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("idea-journal-m0-ideas")),
    );
    expect(upgraded.records).toHaveLength(10);
    expect(upgraded.records[0].title).toBe("My private notes");
    expect(upgraded.archive.past.deleted).toBe(1);
    console.log(
      "Passed local review scheduling, rollover, clearing and sample upgrade checks",
    );
  } finally {
    await context.close();
  }
}
