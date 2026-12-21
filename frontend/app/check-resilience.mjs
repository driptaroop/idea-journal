import { collect } from "../tests/context.mjs";
import { expect } from "@playwright/test";

export async function resilience({ page, dialog, button, snap, base }) {
  const context = page.context();
  const field = (name) => dialog.getByLabel(name, { exact: true });
  const local = () =>
    expect(dialog.getByText(/Saved on this device/)).toBeVisible();
  const home = () => page.goto(base);
  const resume = async (name) => {
    await home();
    await page
      .locator(".draft-row")
      .filter({ hasText: name })
      .getByRole("button", { name: "Resume draft" })
      .click();
  };
  await home();
  await page.evaluate(async () => {
    const open = indexedDB.open("old-local-drafts", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("drafts");
    await new Promise((resolve, reject) => {
      open.onerror = reject;
      open.onsuccess = () => {
        const tx = open.result.transaction("drafts", "readwrite");
        for (const owner of ["Test owner", "Other"]) {
          const key =
            "old:draft:" +
            encodeURIComponent(owner) +
            ":" +
            crypto.randomUUID();
          tx.objectStore("drafts").put(
            {
              key,
              kind: "idea",
              name: "Previous " + owner,
              when: Date.now(),
              values: { Title: ["Earlier idea"] },
            },
            key,
          );
        }
        tx.oncomplete = () => {
          open.result.close();
          resolve();
        };
        tx.onabort = reject;
      };
    });
  });
  await home();
  const prior = page
    .locator(".draft-row")
    .filter({ hasText: "Previous Test owner" });
  await expect(prior).toBeVisible();
  await expect(page.getByText("Previous Other")).toHaveCount(0);
  await prior.getByRole("button", { name: "Discard" }).click();
  await prior
    .getByRole("button", { name: "Discard draft", exact: true })
    .click();
  await expect(prior).toHaveCount(0);
  await home();
  await expect(button("New idea").first()).toBeVisible();
  await expect(page.getByText("Previous Test owner")).toHaveCount(0);
  await button("New idea").first().click();
  await field("Title").fill("Offline notebook");
  await context.setOffline(true);
  await field("Link or quotation").fill("Friday sketches");
  await dialog.getByText("Add details", { exact: true }).click();
  await field("Summary").fill("One thought on a train.");
  await local();
  await button("Save idea").click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await context.setOffline(false);
  await resume("Offline notebook");
  await expect(field("Summary")).toHaveValue("One thought on a train.");
  await expect(
    dialog.getByRole("textbox", { name: "Link or quotation" }),
  ).toHaveValue("Friday sketches");
  await button("Save idea").click();
  await expect(
    page.getByRole("heading", { name: "Offline notebook" }),
  ).toBeVisible();
  const idea = new URL(page.url()).pathname;
  await page.getByRole("link", { name: /Research/ }).click();
  await button("Add finding").click();
  await field("Title").fill("Disputed claim");
  const rich = dialog.getByRole("textbox", { name: "Finding", exact: true });
  await rich.fill("Initial note");
  await button("Save finding").click();
  await button("Edit finding").click();
  await context.setOffline(true);
  await field("Attach files").setInputFiles({
    name: "offline.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Meeting notes"),
  });
  await rich.fill("Local interview");
  await local();
  await expect(dialog.getByText("offline.txt")).toBeVisible();
  await context.setOffline(false);
  const other = await context.newPage();
  await other.goto(base + idea + "?tab=research");
  await other.getByRole("button", { name: "Edit finding" }).click();
  await other
    .getByRole("textbox", { name: "Finding", exact: true })
    .fill("Concurrent evidence");
  await other.getByRole("button", { name: "Save finding" }).click();
  await expect(other.getByRole("dialog")).toHaveCount(0);
  await expect(other.getByText("Concurrent evidence")).toBeVisible();
  await collect(other);
  await other.close();
  await resume("Disputed claim");
  await expect(dialog.getByText(/Concurrent evidence/)).toBeVisible();
  await expect(dialog.getByText(/Local interview/)).toBeVisible();
  await snap("conflict");
  await button("Review my draft").click();
  await expect(rich).toHaveText("Local interview");
  await expect(dialog.getByText("offline.txt")).toBeVisible();
  await rich.fill("Local interview and concurrent evidence");
  await button("Save finding").click();
  await expect(dialog).toHaveCount(0);
  await page.goto(base + idea + "?tab=research");
  await expect(
    page.getByText("Local interview and concurrent evidence"),
  ).toBeVisible();
  await expect(page.getByText("offline.txt").first()).toBeVisible();
  const download = page.waitForEvent("download");
  await button("Export Markdown").click();
  expect((await download).suggestedFilename()).toMatch(/\.md$/);
  await button("Move to Trash").click();
  await dialog.getByRole("button", { name: "Move to Trash" }).click();
  await expect(page.getByLabel("Search ideas")).toBeVisible();
  await page.locator("footer").getByRole("link", { name: "Trash" }).click();
  await expect(page.getByText("Offline notebook")).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await snap("trash");
  await button("Restore").click();
  await expect(page.getByText("Trash is empty")).toBeVisible();
  await page.goto(base + "/browse");

  const selection = page.getByLabel("Select Offline notebook");
  await selection.focus();
  await selection.press("Space");
  await expect(selection).toBeChecked();
  await expect(selection).toBeFocused();
  await page
    .locator(".batch-bar")
    .getByRole("button", { name: "More" })
    .click();
  await page.getByLabel("Bulk action").selectOption("trash");
  await button("Apply").click();
  await button("Confirm move to Trash").click();
  await expect(page.getByText(/1 of 1 saved/)).toBeVisible();
  await page.goto(base + "/trash");
  await button("Delete permanently").click();
  await dialog.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByText("Trash is empty")).toBeVisible();
  await home();
  await expect(page.locator(".daily")).toContainText(/2 deleted/);
  await button("Test owner account").click();
  await page.getByRole("menuitem", { name: "Import and export" }).click();
  const zip = page.waitForEvent("download");
  await button("Download ZIP").click();
  expect((await zip).suggestedFilename()).toBe("library.zip");
  await page.getByLabel("Library file").setInputFiles({
    name: "ideas.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("title,summary\nImport test,Interesting\n"),
  });
  await button("Preview import").click();
  await expect(page.getByText("Import test")).toBeVisible();
  await snap("mobile-transfer");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  const importedId = (
    await page.locator(".import-row small").first().innerText()
  ).split(" · ")[1];
  await button("Import 1 record").click();
  await expect(page.getByText(/Imported 1 new/)).toBeVisible();
  await page.getByLabel("Library file").setInputFiles({
    name: "update.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "id,title,summary\n" + importedId + ",Incoming title,Revised\n",
    ),
  });
  await button("Preview import").click();
  await expect(page.getByText(/Changed fields/)).toContainText("title");
  await expect(button("Import 0 records")).toBeDisabled();
  await page.getByLabel("Resolve Incoming title").selectOption("copy");
  await button("Import 1 record").click();
  await expect(page.getByText(/Imported 1 new/)).toBeVisible();
  await page.goto(base + "/browse");
  await expect(page.getByText("Import test").first()).toBeVisible();
  await expect(page.getByText("Incoming title").first()).toBeVisible();
  console.log(
    "Passed M5 local capture, research conflict recovery, attachment draft, Trash, bulk actions, downloads and import preview.",
  );
}
