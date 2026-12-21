import { expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { readFile } from "node:fs/promises";

export async function checkFindings(browser, root) {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 1366, height: 900 },
    reducedMotion: "reduce",
  });
  const p = await context.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.setDefaultTimeout(7500);
  const button = (name, scope = p) =>
    scope.getByRole("button", { name, exact: true });
  const dialog = p.getByRole("dialog").last();
  const upload = p.getByLabel("Finding attachments");
  const caption = p.getByLabel("Caption for chart.png");
  const rows = p.locator(".finding .finding-file");
  const reports = p.locator(".finding").filter({ hasText: "Weekly study" });
  const assertLayout = async () => {
    expect(
      await p.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          Array.from(document.querySelectorAll(".finding-files,.dialog")).every(
            (el) => el.scrollWidth <= el.clientWidth + 1,
          ),
      ),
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
  };
  const path = (name) => "build/prototype/review/" + name + ".png";
  try {
    await p.goto(root);
    await expect(p.locator(".recent-meta .stage")).toHaveCount(4);
    await expect(p.locator(".recent-meta").first()).toContainText("Shelved");
    await p.evaluate(() => document.fonts.ready);
    await p.locator(".recent").screenshot({ path: path("recent") });
    const buffer = await p.locator(".home-item .glyph").first().screenshot();
    const pdf = await p.pdf({ pageRanges: "1" });
    const image = { name: "chart.png", mimeType: "image/png", buffer };
    const note = {
      name: "results.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("time,count\nTue,6\n"),
    };
    const report = {
      name: "study.pdf",
      mimeType: "application/pdf",
      buffer: pdf,
    };
    await p.setViewportSize({ width: 375, height: 812 });
    await p.locator(".recent").screenshot({ path: path("recent-phone") });
    await p.goto(root + "ideas/ledger");
    await button("Add finding").click();
    await dialog.getByLabel("Finding title").fill("Weekly study");
    await upload.setInputFiles({ ...image, buffer: Buffer.from("broken") });
    await expect(dialog).toContainText("Could not read");
    const chosen = p.waitForEvent("filechooser");
    await button("Attach images or files").click();
    await (await chosen).setFiles([image, note, report]);
    await caption.fill("Trial results");
    await expect(dialog.locator(".finding-file")).toHaveCount(3);
    await assertLayout();
    await p.screenshot({ path: path("finding-draft") });
    await p.reload();
    await button("Resume draft").click();
    await expect(caption).toHaveValue("Trial results");
    await button("Preview chart.png").click();
    await expect(dialog.locator("img")).toBeVisible();
    await button("Close", dialog).click();
    await button("Save finding").click();
    await expect(rows).toHaveCount(3);
    await p.reload();
    await expect(reports.locator(".finding-file")).toHaveCount(3);
    await expect(p.locator(".gallery h2")).toContainText("0");
    await expect(reports).toContainText("Trial results");
    await reports.scrollIntoViewIfNeeded();
    await p.screenshot({ path: path("finding-files-phone") });
    await assertLayout();
    const downloaded = p.waitForEvent("download");
    await p.getByRole("link", { name: "Download results.csv" }).click();
    const file = await downloaded;
    expect(file.suggestedFilename()).toBe(note.name);
    expect(await readFile(await file.path())).toEqual(note.buffer);
    await p.setViewportSize({ width: 1366, height: 900 });
    await button("Preview study.pdf").click();
    await expect(dialog.locator("iframe")).toHaveAttribute("src", /^blob:/);
    await button("Close", dialog).click();
    await button("Edit Weekly study").click();
    await button("Remove chart.png").click();
    await button("Discard").click();
    await expect(button("Preview chart.png")).toBeVisible();
    await button("Edit Weekly study").click();
    await button("Remove chart.png").click();
    await button("Save finding").click();
    await expect(rows).toHaveCount(2);
    await p.reload();
    await expect(rows).toHaveCount(2);
    await p.getByLabel("Theme", { exact: true }).selectOption("dark");
    await button("Edit People want control over entry").click();
    await upload.setInputFiles(image);
    await expect(caption).toBeVisible();
    await assertLayout();
    await button("Save finding").click();
    await expect(rows).toHaveCount(3);
    await button("Interview · Developer 04").click();
    await expect(button("Preview chart.png", dialog)).toBeVisible();
    await button("Back to reading").click();
    await button("Add finding").click();
    await upload.setInputFiles(note);
    await button("Save finding").click();
    await expect(
      p.locator(".finding strong").filter({ hasText: "results.csv" }),
    ).toHaveCount(1);
    expect(errors).toEqual([]);
    console.log(
      "Passed finding attachments, draft recovery, downloads, removal and recent status checks",
    );
  } finally {
    await context.close();
  }
}
