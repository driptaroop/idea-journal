import assert from "node:assert/strict";
import { expect } from "@playwright/test";

// Serve the production bundle at its canonical URL without any live requests.
export async function checkMeasurement(browser, origin, live, html) {
  const website = "ab31baad-fde0-42ba-a02c-337b66813bae";
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const hits = [];
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let blocked = false;
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = request.url();
    if (url === "https://gateway.umami.is/api/send") {
      hits.push({
        body: request.postDataJSON(),
        referer: request.headers().referer,
      });
      if (blocked) return route.abort();
      return route.fulfill({
        status: 200,
        headers: { "Access-Control-Allow-Origin": "*" },
        json: {},
      });
    }
    if (!url.startsWith(live)) {
      errors.push("Unexpected request " + url);
      return route.abort();
    }
    if (request.isNavigationRequest()) {
      return route.fulfill({ contentType: "text/html", body: html });
    }
    const response = await context.request.get(origin + new URL(url).pathname);
    return route.fulfill({ response });
  });
  let navigation = 0;
  const visit = () =>
    page.goto(
      live + `?visit=${++navigation}&input=private-example#private-note`,
      {
        referer: "https://www.google.com/search?q=private-example",
      },
    );
  const copy = page.locator(".copy");
  await visit();
  await expect.poll(() => hits.length).toBe(1);
  await page.evaluate(() => {
    document.title = "private-example";
    document.querySelector("pre code").textContent = "private-example";
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    });
    document
      .querySelector("#standalone a")
      .addEventListener("click", (event) => event.preventDefault());
  });
  await copy.click();
  await expect(copy).toContainText("Copy it manually");
  assert.equal(hits.length, 1);
  await page.locator("header .cta").click();
  await page.locator("header .cta").click();
  await expect.poll(() => hits.length).toBe(2);
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async () => {} },
    }),
  );
  await copy.click();
  await copy.click();
  await expect.poll(() => hits.length).toBe(3);
  blocked = true;
  await page.locator('[aria-controls="standalone"]').click();
  await page.locator("#standalone a").click();
  await expect.poll(() => hits.length).toBe(4);
  await page.locator('[aria-controls="docker"]').click();
  await expect(copy).toBeVisible();
  assert.deepEqual(
    hits,
    [undefined, "install_opened", "docker_copied", "releases_opened"].map(
      (name) => ({
        referer: undefined,
        body: {
          type: "event",
          payload: {
            website,
            hostname: new URL(live).hostname,
            url: new URL(live).pathname,
            referrer: "https://google.com/",
            ...(name ? { name } : {}),
          },
        },
      }),
    ),
  );
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "globalPrivacyControl", { value: true }),
  );
  await visit();
  await page.locator("header .cta").click();
  assert.equal(hits.length, 4);
  assert.deepEqual(errors, []);
  await context.close();
}
