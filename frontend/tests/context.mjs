import { appendFileSync } from "node:fs";
import { join } from "node:path";

// A full navigation discards in-memory counters. Keep the latest snapshot
// per document and collect again before explicitly closing any tab.
export async function testContext(browser, options) {
  const context = await browser.newContext(options);
  if (!process.env.COVER_WORK) return context;
  const path = join(process.env.COVER_WORK, "pages.jsonl");
  context.on("console", (msg) => {
    const text = msg.text();
    if (text.startsWith("__COV__")) appendFileSync(path, text.slice(7) + "\n");
  });
  await context.addInitScript(() => {
    if (window.top !== window) return;
    const id = crypto.randomUUID();
    window.collectCoverage = () => {
      if (!window.__coverage__) return;
      const files = Object.fromEntries(
        Object.entries(window.__coverage__).map(([file, { s, f, b }]) => [
          file,
          { s, f, b },
        ]),
      );
      console.debug("__COV__" + JSON.stringify([id, files]));
    };
    addEventListener("pagehide", window.collectCoverage);
    addEventListener("beforeunload", window.collectCoverage);
    setInterval(window.collectCoverage, 2000);
  });
  return context;
}

export async function collect(page) {
  if (process.env.COVER_WORK)
    await page.evaluate(() => window.collectCoverage?.());
}
