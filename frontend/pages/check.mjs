import { checkMeasurement } from "./check-measurement.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { preview } from "vite";
import { chromium, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

const project = "/idea-journal/";
const live = "https://driptaroop.github.io" + project;
const html = await readFile("build/pages/index.html", "utf8");
assert.doesNotMatch(html, /noindex|localhost|prototype|variant=|@vite/i);
const server = await preview({
  root: "frontend/pages",
  preview: { host: "127.0.0.1", port: 0, open: false },
});
const origin = "http://127.0.0.1:" + server.httpServer.address().port;
const failures = [];

async function audit(page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  for (const violation of violations) {
    for (const node of violation.nodes) {
      failures.push([violation.id, node.target, node.failureSummary]);
    }
  }
}

async function exercise(browser, width, javaScriptEnabled = true) {
  const mobile = width < 760;
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    hasTouch: mobile,
    reducedMotion: mobile ? "reduce" : "no-preference",
    javaScriptEnabled,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("response", (response) => {
    if (!response.ok() || !response.url().startsWith(origin + project)) {
      failures.push([response.status(), response.url()]);
    }
  });
  const response = await page.goto(
    origin + project + (mobile ? "" : "?variant=C"),
  );
  assert.equal(response.status(), 200);
  assert.doesNotMatch(
    response.headers()["x-robots-tag"] ?? "",
    /noindex|\bnone\b/i,
  );
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("head title")).toHaveCount(1);
  await expect(page).toHaveTitle(
    /Idea Journal .*self-hosted idea management and research/i,
  );
  const verification = page.locator(
    'head meta[name="google-site-verification"]',
  );
  await expect(verification).toHaveCount(1);
  await expect(verification).toHaveAttribute("content", /^[\w-]+$/);
  const description = page.locator('meta[name="description"]');
  await expect(description).toHaveCount(1);
  await expect(description).toHaveAttribute(
    "content",
    /compare ideas.*AI agent.*REST API/i,
  );
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    "Decide what to build.",
  );
  const illustration = await page
    .locator(".book img")
    .evaluate(async (image) => {
      await image.decode();
      return image.currentSrc;
    });
  assert.equal(illustration.includes("journal-mobile"), width <= 760);
  const missingIcons = await page
    .locator("svg:visible use")
    .evaluateAll(
      (icons) => icons.filter((icon) => !icon.getBBox().width).length,
    );
  assert.equal(missingIcons, 0);
  const canonical = page.locator('link[rel~="canonical"]');
  await expect(canonical).toHaveCount(1);
  await expect(canonical).toHaveAttribute("href", live);
  const socialURL = page.locator('meta[property="og:url"]');
  await expect(socialURL).toHaveCount(1);
  await expect(socialURL).toHaveAttribute("content", live);
  const card = await page
    .locator('meta[property="og:image"]')
    .getAttribute("content");
  assert.equal(card, live + "share.png");
  const image = await page.request.get(origin + project + "share.png");
  assert.equal(image.status(), 200);
  assert.match(image.headers()["content-type"], /^image\/png/);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    width,
  );
  const code = page.locator("#docker code");
  await expect(code).toContainText("ghcr.io/driptaroop/idea-journal:latest");
  await expect(code).toContainText("127.0.0.1:8080:8080");
  const agents = page.getByRole("region", {
    name: "Research with your AI agent.",
  });
  await expect(page.locator('nav a[href="#agents"]')).toHaveText(
    "API & agents",
  );
  await expect(agents).toContainText("open REST API");
  const companion = agents.getByRole("link", { name: "companion skill" });
  const filename = "idea-journal-research.skill";
  await expect(companion).toHaveAttribute(
    "href",
    project + "skills/" + filename,
  );
  await expect(companion).toHaveAttribute("download", filename);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    companion.click(),
  ]);
  expect(download.suggestedFilename()).toBe(filename);
  expect(await readFile(await download.path())).toEqual(
    await readFile("build/pages/skills/" + filename),
  );
  await expect(
    agents.getByRole("link", { name: "Connect an agent" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/driptaroop/idea-journal#connect-a-research-agent",
  );
  await expect(
    agents.getByRole("link", { name: "OpenAPI 3.1 spec" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/driptaroop/idea-journal/blob/main/api-spec/openapi.yaml",
  );
  const calls = agents.locator("summary");
  await calls.focus();
  await page.keyboard.press("Enter");
  await expect(agents.locator("dl")).toBeVisible();
  await expect(agents.locator("code")).toHaveText([
    "GET /api/v1/ideas?q=Trail%20atlas",
    "POST /api/v1/ideas/{ideaId}/findings",
  ]);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    width,
  );
  if (!javaScriptEnabled) {
    await expect(page.locator("nav")).toBeVisible();
    await expect(page.locator(".markers")).toBeHidden();
    await expect(page.locator(".screen:visible")).toHaveCount(3);
    await expect(page.locator("#standalone")).toBeVisible();
    await expect(code).toBeVisible();
    await context.close();
    return;
  }
  await audit(page);
  await calls.click();
  await expect(agents.locator("dl")).toBeHidden();
  if (mobile) {
    await page.locator(".menu").tap();
    await expect(page.locator("nav")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".menu")).toBeFocused();
    assert.equal(
      await page
        .locator(".pin")
        .first()
        .evaluate((el) => getComputedStyle(el).animationName),
      "none",
    );
  }
  const hint = page.locator(".hint");
  await hint.click();
  await expect(page.locator(".note .close")).toBeFocused();
  if (mobile) await audit(page);
  for (const text of ["August", "map beats", "one trail"]) {
    await expect(page.locator("#note-title")).toContainText(text);
    await page.locator(".next").click();
  }
  await expect(hint).toBeFocused();
  await page.locator(".pin").nth(1).click();
  await expect(page.locator("#note-title")).toContainText("map beats");
  await page.keyboard.press("Escape");
  await expect(page.locator(".pin").nth(1)).toBeFocused();
  await page.getByText("Take the tour").click();
  for (const id of ["library", "research", "compare"]) {
    await page.locator('[aria-controls="' + id + '"]').click();
    const screen = page.locator("#" + id);
    await expect(screen).toBeVisible();
    await screen.locator("img").evaluate((img) => img.decode());
    await screen.locator(".expand").click();
    await page.locator("dialog img").evaluate((img) => img.decode());
    if (mobile && id === "compare") await audit(page);
    await page.keyboard.press("Escape");
    await expect(screen.locator(".expand")).toBeFocused();
  }
  await page.locator("header .cta").click();
  await page.locator('[aria-controls="standalone"]').click();
  await expect(page.locator("#standalone a")).toHaveAttribute(
    "href",
    "https://github.com/driptaroop/idea-journal/releases/latest",
  );
  await expect(code).toBeHidden();
  await page.locator('[aria-controls="docker"]').click();
  if (mobile) {
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: undefined });
    });
    await page.locator(".copy").click();
    await expect(page.locator(".copy")).toContainText("Copy it manually");
    assert.equal(
      await page.evaluate(() => String(getSelection())),
      await code.textContent(),
    );
    await context.close();
    return;
  }
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.locator(".copy").click();
  await expect(page.locator(".copy")).toHaveText("Copied");
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    await code.textContent(),
  );
  await context.close();
}

let browser;
try {
  browser = await chromium.launch();
  await exercise(browser, 1280);
  await exercise(browser, 390);
  await exercise(browser, 320, false);
  await checkMeasurement(browser, origin, live, html);
  assert.deepEqual(failures, []);
  console.log("Pages checks passed on desktop, mobile and without JavaScript.");
} finally {
  await browser?.close();
  await server.close();
}
