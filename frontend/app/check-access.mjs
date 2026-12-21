import { AxeBuilder } from "@axe-core/playwright";
import { expect } from "@playwright/test";

export async function audit(page, label) {
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  for (const v of violations)
    console.error(
      "AXE",
      label,
      v.id,
      v.nodes.length,
      JSON.stringify(
        v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
      ),
    );
  return violations.map((v) => label + " " + v.id);
}

export async function checkLoad(page) {
  const size = await page.evaluate(() => {
    const files = performance
      .getEntriesByType("resource")
      .filter((e) => /\/assets\/.*\.(js|css)$/.test(e.name));
    return files.reduce(
      (total, file) => ({
        encoded: total.encoded + file.encodedBodySize,
        decoded: total.decoded + file.decodedBodySize,
      }),
      { encoded: 0, decoded: 0 },
    );
  });
  console.log("Cold JS and CSS bytes", size);
  expect(size.encoded).toBeGreaterThan(0);
  expect(size.encoded).toBeLessThan(250 * 1024);
  expect(size.encoded).toBeLessThan(size.decoded / 2);
}

export async function shortcuts(page) {
  const skip = page.getByRole("button", { name: "Skip to content" });
  await skip.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  await page.keyboard.press("Control+/");
  const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(help).toBeVisible();
  expect(await audit(page, "keyboard help")).toEqual([]);
  await page.keyboard.press("Alt+n");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
  await expect(page.locator("main")).toBeFocused();
  await page.keyboard.press("Alt+n");
  await expect(
    page.getByRole("dialog").getByLabel("Link or quotation"),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.keyboard.press("Control+k");
  await expect(page.getByLabel("Search ideas")).toBeFocused();
}
