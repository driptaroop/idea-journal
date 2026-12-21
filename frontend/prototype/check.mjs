import { checkReviews } from "./check-reviews.mjs";
import { checkRotation } from "./check-rotation.mjs";
import { checkIcons } from "./check-icons.mjs";
import { checkTrash } from "./check-trash.mjs";
import { checkResearch } from "./check-research.mjs";
import { checkFindings } from "./check-findings.mjs";
import { checkAccount } from "./check-account.mjs";
import { checkHome } from "./check-home.mjs";
import { checkReader } from "./check-reader.mjs";
import { chromium, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1366, height: 850 },
  reducedMotion: "reduce",
});
const p = await context.newPage();
const errors = [];
p.on("pageerror", (error) => errors.push(String(error)));
p.setDefaultTimeout(30000);
const button = (name, root = p) =>
  root.getByRole("button", { name, exact: typeof name === "string" }).first();
const dialog = p.getByRole("dialog").last();
const click = async (name, root) => button(name, root).click();
const check = async () => {
  await expect(p.locator("header")).toBeVisible();
  expect(await p.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(
    true,
  );
};
async function audit() {
  const { violations } = await new AxeBuilder({ page: p })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  for (const v of violations)
    errors.push([v.id, v.nodes[0].target, v.nodes[0].failureSummary]);
}
try {
  const root = "http://127.0.0.1:5173/";
  await checkReviews(browser, root);
  await checkIcons(browser, root);
  await checkRotation(browser, root);
  await checkHome(browser, root);
  await checkAccount(browser, root);
  await checkFindings(browser, root);
  await checkResearch(browser, root);
  await checkTrash(browser, root);
  await checkReader(browser, root);
  await p.goto(root + "browse?view=changes", { timeout: 60000 });
  await expect(p.locator(".reader")).toBeVisible();
  await expect(p.locator(".switcher")).toHaveCount(0);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: "build/prototype/review/reader.png" });
  await click("Next preview");
  await expect(p.locator(".preview h1")).toHaveText("Log scrubber");
  await click("Next preview");
  await expect(p.locator(".reader-changes .change-body")).toHaveCount(2);
  await expect(p.locator(".catchcount")).toHaveText("3 ideas · 4 edits");

  const second = await context.newPage();
  await second.goto(root + "?variant=C");
  await click("Prototype tools", second);
  await second.getByLabel("Agent target").selectOption("ledger");
  await click("Add finding", second.getByRole("dialog"));
  await expect(p.locator(".incoming")).toBeVisible();
  await expect(p.locator(".reader-changes .change-body")).toHaveCount(2);
  await p.locator(".incoming").click();
  await expect(p.locator(".reader-changes .change-body")).toHaveCount(3);
  await expect(p.locator(".catchcount")).toHaveText("3 ideas · 5 edits");
  await click("Open idea");
  await click("Library", p.locator("header"));
  await expect(p.locator(".catchcount")).toHaveText("2 ideas · 2 edits");
  await click("Prototype tools", second);
  await click("Reset samples", second.getByRole("dialog"));
  await second.close();

  const popup = p.waitForEvent("popup");
  await expect(p.locator('a[href="/api/"]')).toHaveCount(0);
  await click("Alex Morgan account");
  await p.getByRole("menuitem", { name: "API reference" }).click();
  const viewer = await popup;
  await expect(viewer).toHaveTitle("API reference · Idea Journal");
  await expect(viewer.getByAltText("Idea Journal")).toHaveJSProperty(
    "complete",
    true,
  );
  const response = await context.request.get(root + "api/openapi.json");
  expect(response.ok()).toBe(true);
  const contract = await response.json();
  expect(contract.info.title).toBe("Idea Journal");
  expect(contract.openapi).toBe("3.1.0");
  expect(
    contract.paths["/tags"].get.parameters.some(
      (p) => p.name === "q" && p.in === "query",
    ),
  ).toBe(true);
  const operations = Object.values(contract.paths).flatMap((item) =>
    Object.values(item).filter((op) => op.operationId),
  );
  expect(contract.paths["/ideas/{ideaId}/position"].put.operationId).toBe(
    "moveIdea",
  );
  expect(contract.paths["/activity/summary"].get.operationId).toBe(
    "getActivitySummary",
  );
  expect(contract.paths["/ideas/{ideaId}"].delete.operationId).toBe(
    "trashIdea",
  );
  expect(contract.paths["/ideas/{ideaId}/permanent"].delete.operationId).toBe(
    "purgeIdea",
  );
  expect(contract.paths["/ideas/{ideaId}/restore"].post.operationId).toBe(
    "restoreIdea",
  );
  for (const field of ["researchTasks", "implementation"]) {
    expect(
      contract.components.schemas.EditIdea.properties[field],
    ).toBeDefined();
    expect(contract.components.schemas.Idea.properties[field]).toBeDefined();
  }
  expect(operations.length).toBeGreaterThan(0);
  await expect(viewer.locator(".opblock")).toHaveCount(operations.length);
  await viewer.screenshot({ path: "build/prototype/review/api.png" });

  const capture = viewer.locator("#operations-ideas-createIdea");
  await capture.locator(".opblock-summary-control").click();
  await expect(capture).toContainText("Idempotency-Key");
  await expect(capture).toContainText("Highlight slow tests");
  await expect(capture.locator(".try-out")).toHaveCount(0);
  await capture.locator(".examples-select select").selectOption({
    label: "Preserve the path and query even after renaming an Idea",
  });
  await expect(capture).toContainText(
    "https://example.org/receipts?mode=weekly",
  );
  await viewer.setViewportSize({ width: 375, height: 812 });
  expect(
    await viewer.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBe(true);
  await viewer.close();

  await p.goto(root + "?variant=A", { timeout: 60000 });
  await check();
  for (const v of "ABC") {
    console.log("Testing", v);
    if (v === "B") await click("Changes");
    await expect(p.locator("body")).toHaveAttribute("data-variant", v);
    await expect(p.locator(".toast")).toHaveCount(0);
    await p.evaluate(() => document.activeElement?.blur());
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({
      path: "build/prototype/review/" + v + "-desktop.png",
    });
    await audit();
    const search = p.getByRole("textbox", { name: "Search ideas" });
    await p.keyboard.press("ArrowDown");
    await expect(p.locator("[data-update]").first()).toBeFocused();
    await search.fill("Receipt backlog");
    await expect(p.locator(".match").first()).toContainText("Receipt backlog");
    await search.fill("");
    await p.setViewportSize({ width: 375, height: 812 });
    await check();
    await p.evaluate(() => {
      document.activeElement?.blur();
      window.scrollTo(0, 0);
    });
    await p.screenshot({ path: "build/prototype/review/" + v + "-phone.png" });
    await audit();
    await p
      .locator(".story.ledger,.feeditem,.file.ledger .filebody")
      .filter({ hasText: "Pocket ledger" })
      .first()
      .click();
    await expect(p.locator(".detail h1")).toHaveText("Pocket ledger");
    await audit();
    await click("Add finding");
    await dialog.getByLabel("Finding title").fill("Testing " + v);
    await dialog
      .getByLabel("Notes")
      .fill("Did the interview change the decision?");
    await dialog.getByLabel("Source").fill("Notes");
    await dialog
      .getByLabel("Assessment")
      .selectOption({ label: "Contradicts" });
    await click("New idea", dialog);
    await dialog
      .getByLabel("Link or quotation")
      .fill("https://example.org/receipts?mode=weekly");
    await click("Save idea", dialog);
    await expect(dialog.getByLabel("Finding title")).toHaveValue(
      "Testing " + v,
    );
    await click("Save finding", dialog);
    await expect(p.locator(".detail")).toContainText("Testing " + v);
    await click("Library", p.locator("header"));
    await expect(p.locator(".catchcount").first()).toHaveText(
      "2 ideas · 2 edits",
    );
    await click("Compare");
    for (const name of ["Pocket ledger", "Log scrubber", "Shelved"])
      await dialog.locator("label").filter({ hasText: name }).click();
    await click("Compare 3 ideas", dialog);
    await check();
    await expect(p.locator(".comparison")).toContainText("Unknown");
    await expect(
      p.locator('[id="Monthly searches"] .cells>div').first(),
    ).toContainText("0");
    await audit();
    await p.locator(".jump select").selectOption({ label: "Evidence" });
    await p.locator(".comparison summary").first().click();
    await click("Receipt backlog");
    await expect(dialog).toContainText("Fridays");
    if (v === "B") await p.goBack();
    else await click("Back to reading", dialog);
    await expect(dialog).toHaveCount(0);
    await expect(button("Receipt backlog")).toBeFocused();
    await click("Choose ideas");
    await dialog
      .locator("label")
      .filter({ hasText: "Highlight slow tests" })
      .click();
    await click("Compare 4 ideas", dialog);
    await expect(p.locator(".comparison")).toContainText("No evidence yet");
    await expect(p.locator(".comparison")).toBeVisible();
    await click("Library", p.locator("header"));
    await click("Prototype tools");
    await click("Reset samples", dialog);
    await p.setViewportSize({ width: 1366, height: 850 });
    await click("Next design");
  }
  await click("Filters");
  await click("Rust", dialog);
  await click("CLI", dialog);
  await expect(button("Show 2 ideas", dialog)).toBeVisible();
  await click(
    "open source",
    dialog.locator(".stack>div").filter({ hasText: "Exclude tags" }),
  );
  await expect(button("Show 1 idea", dialog)).toBeVisible();
  await click(
    "open source",
    dialog.locator(".stack>div").filter({ hasText: "Exclude tags" }),
  );
  await click("Match any", dialog);
  await click("Show 4 ideas", dialog);
  await click("Clear filters");
  await click("New idea");
  await dialog
    .getByLabel("Link or quotation")
    .fill("I only enter receipts on Fridays");
  await dialog.getByLabel("Simulate offline").check();
  await click("Save idea", dialog);
  await expect(dialog).toContainText("Reconnect to retry");
  await p.reload({ timeout: 60000 });
  await click("Resume capture");
  await expect(dialog.getByLabel("Link or quotation")).toHaveValue(
    "I only enter receipts on Fridays",
  );
  await dialog.getByLabel("Simulate offline").uncheck();
  await click("Save idea", dialog);
  await expect(p.locator(".row").first()).toContainText(
    "I only enter receipts on Fridays",
  );
  await p.locator(".story.ledger").click();
  await click("Edit People want control over entry");
  await dialog.getByLabel("Notes").fill("Owner edit");
  await click("Simulate an agent edit");
  await expect(dialog).toContainText("follow-up interview");
  await click("Keep both as separate findings");
  await click("Save finding", dialog);
  await expect(p.locator(".detail")).toContainText("Owner edit");
  await expect(p.locator(".detail")).toContainText("follow-up interview");
  await click("Prototype tools");
  await click("Reset samples", dialog);
  await click("Prototype tools");
  await dialog.getByLabel("Fail the next save").check();
  await click("Close", dialog);
  await click("New idea");
  await dialog
    .getByLabel("Link or quotation")
    .fill("https://example.org/receipts?mode=weekly");
  await click("Save idea", dialog);
  await expect(dialog).toContainText("Save failed");
  await expect(dialog.getByLabel("Link or quotation")).toHaveValue(
    "https://example.org/receipts?mode=weekly",
  );
  await button("Save idea", dialog).dblclick();
  await expect(
    p.locator(".row").filter({ hasText: "example.org" }),
  ).toHaveCount(1);
  await p.locator(".row").first().click();
  await click("Edit idea");
  await dialog.getByLabel("Title").fill("Renamed capture");
  await click("Save changes", dialog);
  await expect(p.locator(".detail h1")).toHaveText("Renamed capture");
  await expect(p.locator("blockquote")).toContainText(
    "https://example.org/receipts?mode=weekly",
  );
  await click("Library", p.locator("header"));
  const other = await context.newPage();
  await other.goto("http://127.0.0.1:5173/?variant=C");
  await p.locator(".story.ledger").click();
  await expect(other.locator(".catchcount")).toHaveText("2 ideas · 2 edits");
  const location = await button(
    "Edit People want control over entry",
  ).boundingBox();
  await click("Prototype tools", other);
  await other.getByLabel("Agent target").selectOption("ledger");
  await click("Add finding", other.getByRole("dialog"));
  await expect(p.locator(".incoming")).toBeVisible();
  expect(
    await button("Edit People want control over entry").boundingBox(),
  ).toEqual(location);
  await p.locator(".incoming").click();
  await expect(p.locator(".detail")).toContainText("A shorter workflow");
  await other.close();
  await click("Prototype tools");
  await click("Empty library", dialog);
  await expect(p.locator(".empty")).toContainText("Save your first idea");
  await click("Prototype tools");
  await click("Long library", dialog);
  await expect(p.locator(".row")).toHaveCount(74);
  await p
    .getByRole("textbox", { name: "Search ideas" })
    .fill("missing from library");
  await expect(p.locator(".empty")).toContainText("No matching ideas");
  expect(errors).toEqual([]);
  console.log(
    "Passed prototype exercises and automated WCAG A/AA checks on the library, detail and comparison views",
  );
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
