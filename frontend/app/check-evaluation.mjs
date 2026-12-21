import { collect } from "../tests/context.mjs";
import { expect } from "@playwright/test";

export async function evaluation({ page, dialog, button, snap, base, path }) {
  const link = (name) => page.getByRole("link", { name });
  const browse = () =>
    page.getByRole("navigation", { name: "Main" }).getByText("Browse").click();
  const save = async (name) => {
    await dialog.getByRole("button", { name, exact: true }).click();
    await expect(dialog).toHaveCount(0);
  };
  const fit = async () =>
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
  await page.setViewportSize({ width: 1366, height: 850 });
  await page.goto(base + path);
  await page.locator(".report-more summary").click();
  await link("Evaluation").click();
  await button("Score idea").click();
  await dialog
    .getByRole("group", { name: "Personal interest" })
    .getByRole("button", { name: "5" })
    .click();
  await dialog
    .getByRole("group", { name: "Required effort" })
    .getByRole("button", { name: "2" })
    .click();
  await save("Save scores");
  await expect(page.getByText("5 / 5", { exact: true })).toBeVisible();
  await button("Link ideas").click();
  await dialog.getByLabel("Relationship").selectOption("depends_on");
  await dialog.locator(".idea-choice").first().click();
  await save("Add link");
  await expect(page.locator(".edge")).toContainText("Depends on");
  await snap("evaluation");
  await page.locator(".edge a").click();
  await page.locator(".report-more summary").click();
  await link("Evaluation").click();
  await expect(page.locator(".edge")).toContainText("Required by");
  await button("Unlink Pocket archive").click();
  await save("Remove link");
  await expect(page.locator(".edge")).toHaveCount(0);
  await browse();
  await button("Filters").click();
  await page.getByText("Scores, searches and dates").click();
  await page.getByLabel("interest Min").fill("4");
  await expect(page.locator(".live-row")).toHaveCount(1);
  await page.getByLabel("Sort ideas").selectOption("interest");
  await button("Views").click();
  await button("Save as new").click();
  await dialog.getByLabel("View name").fill("Worth a weekend");
  await save("Save view");
  await page.reload();
  await expect(page.locator(".live-row")).toHaveCount(1);
  await expect(button("Compact")).toHaveCount(0);
  await expect(button("Reapply")).toHaveCount(0);
  await page.getByLabel("Sort ideas").selectOption("title");
  await button("Reapply").click();
  await expect(page.getByLabel("Sort ideas")).toHaveValue("interest");
  const views = page.getByLabel("Saved views");
  await views.selectOption("");
  await expect(page.locator(".live-row")).toHaveCount(2);
  await views.selectOption({ label: "Worth a weekend" });
  await expect(page.locator(".live-row")).toHaveCount(1);
  await expect(page.getByLabel("Sort ideas")).toHaveValue("interest");
  await snap("view");
  await page.getByLabel("Sort ideas").selectOption("title");
  await button("Update view").click();
  await save("Update view");
  await expect(button("Update view")).toHaveCount(0);
  await expect(page.getByLabel("Sort ideas")).toHaveValue("title");
  await page.getByLabel("Select Pocket archive", { exact: true }).check();
  await page.locator(".view-overflow summary").click();
  await button("Delete view").click();
  await save("Delete view");
  await expect(page.locator(".live-row")).toHaveCount(2);
  await page.getByRole("checkbox", { name: /Select example.org/ }).check();
  await page.setViewportSize({ width: 375, height: 812 });
  await snap("selection");
  await button("Compare (2)").click();
  await expect(page.getByText("Time saved", { exact: true })).toBeVisible();
  await expect(
    page.getByText("High switching cost", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("0", { exact: true })).toBeVisible();
  const benefit = page.getByText("Another benefit", { exact: true });
  await expect(benefit).toBeHidden();
  await page
    .locator(".idea-matrix summary")
    .filter({ hasText: "more findings" })
    .first()
    .click();
  await expect(benefit).toBeVisible();
  await fit();
  await snap("mobile-compare");
  const emptyToggle = page.getByRole("button", { name: /Show empty fields/ });
  const fields = page.locator(".idea-matrix tbody tr");
  const populated = await fields.count();
  await emptyToggle.click();
  expect(await fields.count()).toBeGreaterThan(populated);
  await page.getByRole("button", { name: /Hide empty fields/ }).click();
  await expect(fields).toHaveCount(populated);
  await button("Side by side").click();
  await fit();
  await button("Stack fields").click();
  const comparison = page.url();
  await page.reload();
  await expect(page.locator(".idea-col").first()).toContainText(
    "Pocket archive",
  );
  await page.locator(".decide").first().click();
  await dialog.getByLabel("Status").selectOption("shortlisted");
  await dialog.getByLabel("Decision note").fill("Stronger interview evidence.");
  await save("Save decision");
  await expect(page.locator(".decide").first()).toContainText("shortlisted");
  await page.setViewportSize({ width: 1366, height: 850 });
  await snap("compare");
  await link(/Pocket archive/).click();
  await expect(page.getByText("Stronger interview evidence.")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(comparison);
  await button("Clear selection").click();
  await expect(page.getByLabel("Search ideas")).toBeVisible();
  await expect(page.locator(".selection-bar")).toHaveCount(0);
  await button("Compare").click();
  await dialog.locator(".idea-choice").first().click();
  await dialog.getByRole("button", { name: "Clear selection" }).click();
  await expect(page.locator(".selection-bar")).toHaveCount(0);

  await button("Random idea").click();
  await expect(page).toHaveURL(/\/ideas\//);
  await button("New idea").click();
  await dialog.getByLabel("Title", { exact: true }).fill("Pocket archive");
  await expect(dialog.getByText(/already exists/)).toBeVisible();
  await dialog.getByLabel("Title", { exact: true }).fill("Review on mobile");
  await save("Save idea");
  await expect(
    page.getByRole("heading", { name: "Review on mobile" }),
  ).toBeVisible();
  await button("Edit idea").click();
  await dialog.getByLabel("Review date").fill("2020-04-04");
  await save("Save changes");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByText("Home")
    .click();
  const due = page.getByRole("region", { name: "Due for review" });
  await expect(due.getByRole("button", { name: "Next idea" })).toBeVisible();
  const first = await due.locator("strong").textContent();
  await due.getByRole("button", { name: "Next idea" }).click();
  await expect(due.locator("strong")).not.toHaveText(first);
  await expect(
    due.getByRole("button", { name: "Resume rotation" }),
  ).toBeVisible();
  await page.getByLabel("Inactivity period").selectOption("7");
  await page.reload();
  await expect(page.getByLabel("Inactivity period")).toHaveValue("7");
  await expect(page.getByText(/changes in 30 days/).first()).toBeVisible();
  await expect(
    page.getByRole("link", { name: "View activity" }),
  ).toHaveAttribute("href", "/activity");
  await expect(page.getByText("More ways to browse")).toHaveCount(0);
  await snap("discover");
  await page.setViewportSize({ width: 375, height: 812 });
  await fit();
  await snap("mobile-discover");
  await page.setViewportSize({ width: 1366, height: 850 });
  await browse();
  await button("New idea").click();
  await dialog.getByLabel("Title", { exact: true }).fill("Fourth idea");
  await save("Save idea");
  await browse();
  await page.setViewportSize({ width: 375, height: 812 });
  await button("Filters").click();
  await button("initial").click();
  await button("shortlisted").click();
  await page.getByText("Scores, searches and dates").click();
  await fit();
  await snap("mobile-filters");
  await button("Reset filters").click();
  await button("Compare").click();
  await expect(dialog.locator(".idea-choice")).toHaveCount(4);
  for (const entry of await dialog.locator(".idea-choice").all())
    await entry.click();
  await button("Compare (4)").click();
  await expect(page.locator(".idea-col")).toHaveCount(4);
  await snap("mobile-four");
  await fit();
  await page
    .getByRole("button", { name: "Remove Fourth idea from comparison" })
    .click();
  await expect(page.locator(".idea-col")).toHaveCount(3);
  await button("Clear selection").click();
  await expect(page.locator(".selection-bar")).toHaveCount(0);
  await expect(page.getByLabel("Search ideas")).toBeVisible();
  await page.setViewportSize({ width: 1366, height: 850 });
  const tab = await page.context().newPage();
  try {
    await tab.goto(comparison);
    await expect(tab.locator(".idea-col")).toHaveCount(2);
    await tab.getByRole("button", { name: "Clear selection" }).click();
    await expect(tab).toHaveURL(base + "/browse");
  } finally {
    await collect(tab);
    await tab.close();
  }
  console.log(
    "Passed M3 scoring, bidirectional links, live saved views, mobile comparison, decisions, selection reset and random discovery.",
  );
}
