import { chromium, expect } from "@playwright/test";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { testContext, collect } from "./context.mjs";

async function tags(page) {
  const field = page.getByRole("combobox", { name: "Tags" });
  const option = page.getByRole("option");
  const chips = page.locator(".tag-chip");
  await field.fill("design");
  await expect(page.getByRole("listbox").getByRole("option")).toHaveText([
    "Design",
    "Design systems",
    "Web design",
  ]);
  await field.press("ArrowUp");
  await expect(option.filter({ hasText: "Web design" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await field.press("ArrowUp");
  await field.press("Enter");
  await expect(chips).toHaveText(["Design systems"]);
  await field.fill("mobile,Design systems, New tag");
  await expect(chips).toHaveText(["Design systems", "Mobile"]);
  await page.getByRole("option", { name: "Create “New tag”" }).click();
  await field.fill("MOBILE");
  await expect(page.getByText("Already added.")).toBeVisible();
  await field.press(",");
  await expect(chips).toHaveCount(3);
  await field.press("Backspace");
  await expect(chips).toHaveCount(2);
  await page.getByLabel("Remove tag Mobile").click();
  await expect(field).toBeFocused();
  await field.press("ArrowDown");
  await field.press("Enter");
  await expect(chips).toHaveText(["Design systems", "Design"]);
  await field.press("Escape");
  await expect(field).toHaveAttribute("aria-expanded", "false");
}

async function icons(page) {
  const trigger = page.getByRole("button", { name: /Idea icon/ });
  const search = page.getByRole("searchbox");
  const choices = page
    .getByRole("group", { name: "Choose an icon" })
    .getByRole("button");
  await expect(page.locator("#fallback [data-icon]")).toHaveAttribute(
    "data-icon",
    "document",
  );
  await trigger.press("Enter");
  await expect(search).toBeFocused();
  await search.fill("missing");
  await search.press("Enter");
  await expect(page.getByText(/No matching icons/)).toBeVisible();
  await search.fill("");
  await search.press("ArrowDown");
  await expect(choices.first()).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(choices.nth(1)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowUp");
  await expect(search).toBeFocused();
  await search.fill("rocket");
  await search.press("Enter");
  await expect(trigger).toContainText("Rocket");
  await trigger.click();
  await choices.first().click();
  await expect(trigger).toContainText("Document");
  await trigger.click();
  await search.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await trigger.click();
  await expect(search).toHaveCount(0);
}

async function chart(page) {
  const plot = page.getByRole("group", { name: "Activity by day" });
  const bars = plot.getByRole("button");
  await expect(page.getByText(/No activity recorded/)).toBeVisible();
  await expect(bars).toHaveCount(7);
  await bars.last().press("ArrowRight");
  await expect(bars.first()).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(bars.last()).toBeFocused();
  await bars.nth(1).click();
  await bars.nth(2).hover();
  await expect(page.locator(".daily-detail")).toContainText("2 deleted");
  await page.getByLabel("Activity period").first().selectOption("14");
  await expect(bars).toHaveCount(14);
  await expect(bars.nth(2)).toHaveAttribute("aria-pressed", "true");
}

async function attachments(page) {
  await expect(page.getByText("Preview unavailable")).toBeVisible();
  await page.getByText("Remove on save").click();
  await expect(page.getByText(/permanently delete 1/)).toBeVisible();
  await page.getByText("Undo removal").click();
  await expect(page.getByText(/permanently delete/)).toHaveCount(0);
  await page
    .getByLabel("Attach files")
    .setInputFiles({
      name: "second.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("data"),
    });
  await page.getByLabel("second.txt", { exact: true }).fill("Interview note");
  await page.getByLabel("Remove first.txt").click();
  await expect(page.getByPlaceholder("Caption")).toHaveValue("Interview note");
  await page.getByRole("button", { name: "paper.pdf", exact: true }).click();
  await expect(page.getByRole("dialog").locator("iframe")).toHaveAttribute(
    "src",
    /^blob:/,
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const bundle = await build({
  configFile: false,
  plugins: [react()],
  logLevel: "error",
  build: {
    write: false,
    rollupOptions: {
      input: "frontend/tests/components.jsx",
      output: { inlineDynamicImports: true },
    },
  },
});
const script = bundle.output.find((f) => f.type === "chunk").code;
const browser = await chromium.launch();
try {
  const ctx = await testContext(browser);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/")
      return route.fulfill({
        contentType: "text/html",
        body: '<div id="root"></div><script type="module" src="/fixture.js"></script>',
      });
    if (path === "/fixture.js")
      return route.fulfill({ contentType: "text/javascript", body: script });
    if (path.endsWith("paper/content"))
      return route.fulfill({
        contentType: "application/octet-stream",
        body: "%PDF-1.4",
      });
    return route.fulfill({ status: 404 });
  });
  await page.goto("http://127.0.0.1/");
  for (const test of [tags, icons, chart, attachments]) {
    await test(page);
    console.log("Passed component:", test.name);
  }
  expect(errors).toEqual([]);
  await collect(page);
} finally {
  await browser.close();
}
