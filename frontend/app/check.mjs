import { library } from "./check-library.mjs";
import { testContext, collect } from "../tests/context.mjs";
import { audit, checkLoad, shortcuts } from "./check-access.mjs";
import { resilience } from "./check-resilience.mjs";
import { agents } from "./check-agents.mjs";
import { evaluation } from "./check-evaluation.mjs";
import { research } from "./check-research.mjs";
import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const data = await mkdtemp(join(tmpdir(), "idea-journal-test-"));
let server, browser, page;
async function start() {
  server = spawn(process.env.IDEA_JOURNAL_BINARY || "build/m6/idea-journal", [
    "-listen",
    "127.0.0.1:0",
    "-data",
    data,
  ]);
  const [msg] = await once(server.stderr, "data");
  const url = String(msg).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  if (!url) throw new Error(String(msg));
  server.stderr.pipe(process.stderr);
  return url;
}
async function stop() {
  if (server && server.exitCode === null && server.signalCode === null) {
    const done = once(server, "exit");
    server.kill();
    await done;
  }
}
try {
  let base = await start();
  browser = await chromium.launch();
  const context = await testContext(browser, {
    viewport: { width: 1366, height: 850 },
  });
  page = await context.newPage();
  page.setDefaultTimeout(4500);
  const errors = [];
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.hostname !== "127.0.0.1")
      errors.push("Unexpected request to " + url.origin);
  });
  page.on("console", (msg) => {
    if (
      msg.type() === "error" &&
      msg.text().includes("Content Security Policy")
    )
      errors.push(msg.text().slice(0, 200));
  });
  page.on("pageerror", (err) => {
    errors.push(err.message);
    console.error(err);
  });
  page.on("response", (response) => {
    if (response.status() >= 400 && response.status() !== 401)
      console.error(response.status(), response.url());
  });
  const password = randomUUID();
  const credentials = async () => {
    await page.getByLabel("Username").fill("Test owner");
    await page.getByLabel("Password").fill(password);
  };
  const button = (name) => page.getByRole("button", { name, exact: true });
  const snap = async (name) => {
    errors.push(...(await audit(page, name)));
    await page.screenshot({
      path: "build/m6/" + name + ".png",
      fullPage: true,
    });
  };
  await page.goto(base);
  await page.getByLabel("Username").waitFor();
  if (!process.env.COVER_WORK) await checkLoad(page);
  await snap("setup");
  await credentials();
  await button("Create account").click();
  await expect(page.getByText("Save your first idea")).toBeVisible();
  expect((await context.cookies(base)).map((c) => c.name)).toContain(
    "idea_journal_session",
  );
  await snap("empty");
  await page.goto(base + "/about");
  const about = page.getByRole("main");
  await expect(
    about.getByRole("heading", { name: "About Idea Journal" }),
  ).toBeVisible();
  for (const width of [1366, 375]) {
    await page.setViewportSize({ width, height: 850 });
    const links = about.locator("p a");
    await expect(links).toHaveCount(5);
    for (const link of await links.all())
      await expect(link).toHaveCSS("display", "inline");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await snap(width === 375 ? "about-mobile" : "about");
  }
  await page.setViewportSize({ width: 1366, height: 850 });
  await page.goto(base);
  await expect(page.getByText("Save your first idea")).toBeVisible();
  const background = () =>
    page
      .locator("body")
      .evaluate((body) => getComputedStyle(body).backgroundColor);
  const lightBackground = await background();
  const theme = page.getByRole("radiogroup", { name: "Theme" });
  await theme.getByRole("radio", { name: "Dark" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(theme.getByRole("radio", { name: "Dark" })).toBeChecked();
  const darkBackground = await background();
  expect(darkBackground).not.toBe(lightBackground);
  await theme.getByRole("radio", { name: "Dark" }).press("ArrowLeft");
  await expect(theme.getByRole("radio", { name: "Light" })).toBeChecked();
  await expect.poll(background).toBe(lightBackground);
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await theme.getByRole("radio", { name: "System" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
  await expect.poll(background).toBe(darkBackground);
  await snap("theme-system-dark");
  await page.emulateMedia({
    reducedMotion: "no-preference",
    colorScheme: "light",
  });
  await expect(theme.getByRole("radio", { name: "System" })).toBeChecked();
  await expect(page.getByText("More ways to browse")).toHaveCount(0);
  await button("New idea").first().click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Link or quotation")
    .fill("I only enter receipts on Fridays. By then I’ve lost a few.");
  await dialog.getByRole("button", { name: /Idea icon/ }).click();
  await button("Book").click();
  await dialog.getByText("Add details", { exact: true }).click();
  await dialog.getByLabel("Tags", { exact: true }).fill("Finance");
  await snap("capture");
  await button("Save idea").click();
  await expect(
    page.locator(".original-source").getByRole("blockquote"),
  ).toContainText("receipts");
  const path = new URL(page.url()).pathname;
  await button("Edit idea").click();
  await dialog.getByLabel("Title", { exact: true }).fill("Pocket archive");
  await dialog.getByLabel("Review date").fill("2020-04-04");
  for (const purpose of ["personal", "community"])
    await dialog
      .locator('input[name="purpose"][value="' + purpose + '"]')
      .check();
  await button("Save changes").click();
  await expect(
    page.getByRole("heading", { name: "Pocket archive" }),
  ).toBeVisible();
  const purposes = page.getByRole("list", { name: "Purpose" });
  await expect(purposes.getByRole("listitem")).toHaveText([
    "personal",
    "community",
  ]);
  await expect(purposes.locator("svg")).toHaveCount(2);
  await button("Change status").click();
  await dialog.getByLabel("Status").selectOption("exploring");
  await dialog.getByLabel("Decision note").fill("Keep the full quotation.");
  await button("Save decision").click();
  await expect(page.getByText("Keep the full quotation.")).toBeVisible();
  await snap("detail");
  await button("Test owner account").click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(button("Sign in")).toBeVisible();
  await stop();
  base = await start();
  await page.goto(base);
  await credentials();
  await button("Sign in").click();
  await expect(page.getByText("Recently worked on")).toBeVisible();
  await snap("home");
  await shortcuts(page);
  await page.getByLabel("Search ideas").fill("receipts");
  await button("Filters").click();
  await button("Finance").click();
  await expect(
    page.getByRole("link", { name: /Pocket archive/ }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("link", { name: /Pocket archive/ }),
  ).toBeVisible();
  await snap("library");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await snap("mobile-library");
  await page.emulateMedia({
    colorScheme: "light",
    reducedMotion: "no-preference",
  });
  await page.getByRole("link", { name: /Pocket archive/ }).click();
  await expect(page).toHaveURL(base + path);
  await page.reload();
  await expect(
    page.locator(".original-source").getByRole("blockquote"),
  ).toContainText("receipts");
  await expect(button("Change status")).toBeVisible();
  await expect(page.getByText("Keep the full quotation.")).toBeVisible();
  await expect(page.locator("main [data-icon=book]")).toHaveCount(1);
  await snap("mobile-detail");
  await button("Edit idea").click();
  await dialog.getByLabel("Summary").fill("Updated from a phone");
  await button("Save changes").click();
  await expect(page.getByText("Updated from a phone")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.goBack();
  await expect(page.getByLabel("Search ideas")).toHaveValue("receipts");
  await page.setViewportSize({ width: 1366, height: 850 });
  await page.goto(base);
  // Loopback exposes randomUUID even over HTTP. Simulate a LAN origin until reload.
  await page.evaluate(() => {
    Object.defineProperty(crypto, "randomUUID", { value: undefined });
  });
  await page.getByRole("navigation").getByText("Browse").click();
  await expect(page.locator(".preview h1")).toHaveText("Pocket archive");
  await button("New idea").click();
  await dialog
    .getByLabel("Link or quotation")
    .fill("https://example.org/ref?test=1");
  const create = page.waitForRequest(
    (req) => req.method() === "POST" && req.url() === base + "/api/v1/ideas",
  );
  await button("Save idea").click();
  expect((await create).headers()["idempotency-key"]).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  await expect(
    page.getByRole("link", { name: /https:.*example.org/ }),
  ).toBeVisible();
  await page.getByRole("navigation").getByText("Browse").click();
  const row = page.locator(".live-row");
  await expect(row.first()).toContainText("example.org");
  await row.first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".preview h1")).toHaveText("Pocket archive");
  await page.keyboard.press("ArrowUp");
  await expect(page.locator(".preview h1")).toContainText("example.org");
  await page.keyboard.press("/");
  await expect(page.getByLabel("Search ideas")).toBeFocused();
  await row.first().focus();
  await page.keyboard.press("n");
  await expect(dialog.getByLabel("Link or quotation")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  const handle = page.getByRole("button", { name: /Reorder Pocket/ });
  await handle.focus();
  await handle.press("Space");
  await expect(page.getByRole("status")).toContainText(/2 of 2/);
  // dnd-kit measures targets and installs its keyboard listener on the next task.
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        setTimeout(() => requestAnimationFrame(resolve), 0),
      ),
  );
  await page.keyboard.press("ArrowUp");
  await expect(page.getByText(/Position 1 of 2/)).toBeAttached();
  await page.keyboard.press("Space");
  await expect(row.first()).toContainText("Pocket archive");
  await page.reload();
  await expect(row.first()).toContainText("Pocket archive");
  await button("Filters").click();
  await button("Manage tags").click();
  await dialog
    .getByRole("combobox", { name: "Tag", exact: true })
    .selectOption({ label: "Finance (1)" });
  await dialog.getByLabel("Name", { exact: true }).fill("Budget");
  await button("Save tag").click();
  await expect(button("Budget")).toBeVisible();
  await expect(row.first().locator(".tag-chip")).toHaveText("Budget");
  await page.goto(base + path);
  await research({ page, button, dialog, snap });
  await evaluation({ page, button, dialog, snap, base, path });
  await agents({ page, dialog, button, snap, base, browser, password, errors });
  await resilience({ page, dialog, button, snap, base });
  await library({ page, base, button, dialog });
  await page.goto(base + "/api/");
  await expect(page.locator(".opblock")).toHaveCount(78);
  expect(errors).toEqual([]);
  console.log(
    "Passed owner setup, capture, rename, status, restart, sign-in, filters, deep links, mobile navigation and API reference.",
  );
} catch (e) {
  if (page && !(await page.locator(".token-reveal").count())) {
    console.error((await page.locator("body").innerText()).slice(0, 600));
    await page.screenshot({ path: "build/m6/failure.png" });
  }
  throw e;
} finally {
  if (page && !page.isClosed()) await collect(page);
  await browser?.close();
  await stop();
  await rm(data, { recursive: true, force: true });
}
