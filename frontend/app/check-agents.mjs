import { strFromU8, unzipSync } from "fflate";
import { posix } from "node:path";
import { testContext, collect } from "../tests/context.mjs";
import { audit } from "./check-access.mjs";
import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

export async function agents({
  page,
  dialog,
  button,
  snap,
  base,
  browser,
  password,
  errors,
}) {
  await button("Test owner account").click();
  await page.getByRole("menuitem", { name: "Agent access" }).click();
  await button("New token").click();
  await dialog.getByLabel("Token name").fill("Field researcher");
  await expect(dialog.getByLabel("Read", { exact: true })).toBeChecked();
  await dialog.getByLabel("Append only", { exact: true }).check();
  await snap("grant");
  await button("Create token").click();
  const key = await dialog.getByLabel("Token secret").inputValue();
  expect(key.startsWith("idea_journal_")).toBe(true);
  await button("Done").click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Never used")).toBeVisible();
  expect((await page.content()).includes(key)).toBeFalsy();
  const folder = "idea-journal-research";
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download companion skill" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(folder + ".skill");
  const files = unzipSync(await readFile(await download.path()));
  expect(files[folder + "/SKILL.md"]).toBeDefined();
  expect(files[folder + "/agents/openai.yaml"]).toBeDefined();
  for (const [path, bytes] of Object.entries(files)) {
    expect(
      path.startsWith(folder + "/") && posix.normalize(path) === path,
    ).toBe(true);
    expect(Buffer.from(bytes)).toEqual(await readFile("skills/" + path));
    if (!path.endsWith(".md")) continue;
    for (const [, link] of strFromU8(bytes).matchAll(/\]\(([^)#]+)\)/g)) {
      if (/^https?:/.test(link)) continue;
      const target = posix.join(posix.dirname(path), link);
      expect(
        files[target],
        "Broken companion link from " + path + " to " + target,
      ).toBeDefined();
    }
  }

  // Check the installed download against the same release's vocabulary.
  const contract = await fetch(base + "/api/openapi.json");
  const { IdeaIcon, Topic } = (await contract.json()).components.schemas;
  // Findings use sentence case labels. The "custom" section value
  // represents arbitrary text in the finding editor.
  const labels = Topic.enum
    .filter((id) => id !== "custom")
    .map((id) => id[0].toUpperCase() + id.slice(1).replaceAll("_", " "));
  for (const [guide, choices] of [
    ["capture", IdeaIcon.enum],
    ["research", labels],
  ]) {
    const content = strFromU8(files[folder + "/references/" + guide + ".md"]);
    const missing = choices.filter(
      (choice) => !content.includes("`" + choice + "`"),
    );
    expect(missing, "Missing choices in " + guide).toEqual([]);
  }

  const headers = { Authorization: "Bearer " + key };
  const library = await fetch(base + "/api/v1/ideas", { headers });
  expect(library.status).toBe(200);
  const items = (await library.json()).items;
  const first = items.find((i) => i.title === "Pocket archive");
  const second = items.find((i) => i.title === "Fourth idea");
  async function add(idea, content) {
    const response = await fetch(
      base + "/api/v1/ideas/" + idea.id + "/findings",
      {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
          "Idempotency-Key": randomUUID(),
        },
        body: JSON.stringify({ content, assessment: "supports" }),
      },
    );
    expect(response.status).toBe(201);
  }
  await add(first, "Interviews show people need offline capture.");
  await add(first, "Receipts arrive on Fridays.");
  await add(second, "One more idea to review.");
  await page.goto(base);
  await expect(page.getByText("2 ideas · 3 edits")).toBeVisible();
  await page.getByLabel("Activity period", { exact: true }).selectOption("14");
  await expect(page.locator(".daily-plot button")).toHaveCount(14);
  await snap("catch-up");
  await page.getByRole("link", { name: "View changes" }).click();
  await page
    .locator(".change-entry")
    .filter({ hasText: "Pocket archive" })
    .locator(".reader-entry")
    .click();
  await expect(page.locator(".preview-updates")).toContainText(
    "Receipts arrive on Fridays.",
  );
  await expect(page.locator(".preview-updates")).toContainText(
    "Interviews show people need offline capture.",
  );
  await page.locator(".change-entry summary").first().click();
  await expect(page.getByText("2 ideas · 3 edits")).toBeVisible();
  await snap("changes");
  const mobile = await testContext(browser, {
    viewport: { width: 375, height: 812 },
  });
  try {
    const phone = await mobile.newPage();
    phone.setDefaultTimeout(6000);
    phone.on("pageerror", (err) => errors.push(err.message));
    await phone.goto(base + "/changes");
    await phone.getByLabel("Username").fill("Test owner");
    await phone.getByLabel("Password").fill(password);
    await phone.getByRole("button", { name: "Sign in" }).click();
    await expect(phone.getByText("2 ideas · 3 edits")).toBeVisible();
    errors.push(...(await audit(phone, "phone-changes")));
    await phone.screenshot({
      path: "build/m6/phone-changes.png",
      fullPage: true,
    });
    const seen = phone.waitForResponse((r) => r.url().endsWith("/seen"));
    await phone.getByRole("link", { name: /Pocket archive/ }).click();
    expect((await seen).status()).toBe(204);
    await expect(phone.locator(".timeline .event-line").first()).toContainText(
      "Field researcher",
    );
    errors.push(...(await audit(phone, "phone-history")));
    await phone.screenshot({ path: "build/m6/phone-history.png" });
    expect(
      await phone.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
    await button("Refresh").click();
    await expect(page.getByText("1 idea · 1 edit")).toBeVisible();
    await add(first, "Later follow-up");
    await phone.getByRole("link", { name: /Research/ }).click();
    await expect(
      phone.locator("article.evidence").getByText("Later follow-up"),
    ).toBeVisible();
    await button("Refresh").click();
    await expect(page.getByText("2 ideas · 2 edits")).toBeVisible();
    await phone.goto(base + "/agents");
    await expect(phone.getByText(/Last used/)).toBeVisible();
    errors.push(...(await audit(phone, "phone-tokens")));
    await phone.screenshot({
      path: "build/m6/phone-tokens.png",
      fullPage: true,
    });
    expect(
      await phone.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
  } finally {
    for (const page of mobile.pages()) await collect(page);
    await mobile.close();
  }
  await page.getByRole("link", { name: "Activity", exact: true }).click();
  await expect(page.locator(".event-line").first()).toContainText(
    "Field researcher",
  );
  await page.goto(base + "/agents");
  await expect(page.getByText(/Last used/)).toBeVisible();
  await snap("tokens");
  await button("Revoke Field researcher").click();
  await button("Revoke token").click();
  await expect(page.locator(".token-line")).toHaveCount(0);
  expect((await fetch(base + "/api/v1/ideas", { headers })).status).toBe(401);
  console.log(
    "Passed M4 token issuance, skill download, charts, grouped updates, two owner sessions, late edits and revocation.",
  );
}
