import { expect } from "@playwright/test";

export async function research({ page, button, dialog, snap }) {
  const tab = async (name) => {
    const target = page
      .getByRole("navigation", { name: "Idea details" })
      .getByRole("link", { name });
    if (!(await target.isVisible()))
      await page.locator(".report-more summary").click();
    await target.click();
  };
  const field = (name) => dialog.getByLabel(name, { exact: true });
  const submit = async (name) => {
    await button(name).click();
    await expect(dialog).toHaveCount(0);
  };
  const image = {
    name: "sketch.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    ),
  };
  const file = {
    name: "transcript.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Observation"),
  };
  const add = async (title, note, assessment) => {
    await button("Add finding").click();
    await field("Title").fill(title);
    await dialog
      .getByRole("textbox", { name: "Finding", exact: true })
      .fill(note);
    await dialog
      .getByRole("combobox", { name: "Assessment" })
      .selectOption(assessment);
    await button("Add source").click();
    await field("Source URL").fill("https://example.org/study");
    await submit("Save finding");
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  };
  await tab(/Implementation/);
  await button("Add plan").click();
  await page.getByLabel("Next milestone").fill("Test the prototype");
  await page.getByLabel("First release").fill("Local receipt capture");
  await button("Save implementation").click();
  await expect(page.getByText("Test the prototype")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Local receipt capture")).toBeVisible();
  await snap("implementation");
  await tab(/Research/);
  await expect(page.getByText("Templates", { exact: true })).toHaveCount(0);
  await button("Add finding").click();
  await field("Topic").fill("Pricing");
  await field("Title").fill("Subscription pricing");
  await button("Add metric").click();
  await field("Label").fill("Target");
  await field("Value").fill("50");
  await field("Unit").fill("per month");
  await field("Currency").fill("USD");
  await field("Source URL").fill("https://example.org/pricing");
  await submit("Save finding");
  await expect(page.getByText(/Target · 50/)).toBeVisible();
  const pricingSource = page.locator('a[href="https://example.org/pricing"]');
  await expect(pricingSource).toBeVisible();
  await button("Edit finding").click();
  await field("Source URL").clear();
  await submit("Save finding");
  await page.reload();
  await expect(page.getByText(/Target · 50/)).toBeVisible();
  await expect(pricingSource).toHaveCount(0);
  await add("Time saved", "A weekly export saved two hours.", "supports");
  await add(
    "High switching cost",
    "Three people preferred their existing ledger.",
    "contradicts",
  );
  await button("Pin Time saved").click();
  await expect(button("Unpin Time saved")).toBeVisible();
  await add("Another benefit", "A later, unpinned report.", "supports");
  await snap("findings");
  await page.setViewportSize({ width: 375, height: 812 });
  await button("Add finding").click();
  await dialog.locator('input[type="file"]').setInputFiles([file, image]);
  await submit("Save finding");
  await expect(page.getByRole("heading", { name: file.name })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Download transcript.txt" }),
  ).toBeVisible();
  await snap("mobile-research");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  const entry = page
    .locator("article.evidence")
    .filter({ hasText: "transcript.txt" });
  await entry.getByRole("button", { name: "Edit finding" }).click();
  await button("Remove on save").first().click();
  await submit("Save finding");
  await expect(
    page.getByRole("link", { name: "Download transcript.txt" }),
  ).toHaveCount(0);
  await tab(/To-do/);
  await page.getByLabel("New research task").fill("Check receipts");
  await button("Add task").click();
  await page.getByRole("checkbox", { name: "Check receipts" }).click();
  await expect(
    page.getByRole("checkbox", { name: "Check receipts" }),
  ).toBeChecked();
  await expect(
    page
      .locator(".research-item")
      .filter({ hasText: "Completed Check receipts" }),
  ).toBeVisible();
  await tab(/Search demand/);
  await button("Add observation").click();
  await field("Keyword").fill("organize receipts");
  await field("Geography").fill("India");
  await field("Observation date").fill("2026-02-01");
  await field("Monthly searches").fill("0");
  await submit("Save observation");
  await expect(page.getByText("0 searches/month")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Primary", { exact: true })).toBeVisible();
  await snap("demand");
  await tab(/Competition/);
  await button("Add competitor").click();
  await field("Name").fill("Spreadsheets");
  await field("Pricing").fill("Free");
  await field("Strengths").fill("Familiar");
  await submit("Save competitor");
  await button("Edit competitor").click();
  await expect(field("Name")).toHaveValue("Spreadsheets");
  await dialog
    .getByRole("textbox", { name: "Pricing" })
    .fill("Free personal plan");
  await submit("Save competitor");
  await expect(
    page.getByText("Free personal plan", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Familiar")).toBeVisible();
  await tab(/Files/);
  await button("Add mockup").click();
  await dialog.locator('input[type="file"]').setInputFiles(image);
  await submit("Upload");
  await button("Set as cover").click();
  await expect(button("Remove cover")).toBeVisible();
  await page.reload();
  await expect(button("Remove cover")).toBeVisible();
  await expect(page.locator("img.mock-preview")).toHaveJSProperty(
    "naturalWidth",
    1,
  );
  await page
    .getByRole("navigation", { name: "Main" })
    .getByText("Browse")
    .click();
  await expect(page.locator(".row-cover")).toHaveJSProperty("naturalWidth", 1);
  await page.getByLabel("Search ideas").fill("switching");
  await expect(page.locator(".live-row")).toHaveCount(1);
  await expect(page.getByText("0 searches/mo", { exact: true })).toBeVisible();
  console.log(
    "Passed M2 topics, metrics, opposing findings, file edits, tasks, demand, competition, mockups and research search.",
  );
}
