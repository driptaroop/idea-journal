import { expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

export async function checkReader(browser, root) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 910 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const p = await context.newPage();
  const errors = [];
  p.on("pageerror", (error) => errors.push(String(error)));
  p.setDefaultTimeout(7500);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const names = p.locator(".feeditem b");
  const order = [
    "Pocket ledger",
    "Log scrubber",
    "Build timer",
    "Highlight slow tests",
    "Build timer",
    "Trail notes",
    "Quiet hours",
    "Pantry scan",
    "Reading queue",
    "Window garden",
  ];
  try {
    await p.goto(root);
    await p.getByRole("link", { name: "Browse", exact: true }).click();
    await expect(button("Library")).toHaveAttribute("aria-pressed", "true");
    await expect(names).toHaveText(order);
    await expect(button("Browse groups")).toHaveCount(0);
    const trigger = p.locator('[aria-controls="filter-panel"]');
    const panel = p.locator("#filter-panel");
    const shortcut = (name) => panel.getByRole("button", { name });
    const preview = p.locator(".preview h1");
    await p.evaluate(() => document.fonts.ready);
    const before = await preview.boundingBox();
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(panel).toBeVisible();
    await expect(panel).toHaveCSS("opacity", "1");
    await expect(p.getByRole("dialog")).toHaveCount(0);
    expect(await preview.boundingBox()).toEqual(before);
    await p.screenshot({ path: "build/prototype/review/library-filters.png" });
    await shortcut(/^Favorites/).click();
    await expect(names).toHaveText(["Pocket ledger", "Log scrubber"]);
    await expect(panel).toBeVisible();
    await button("Next preview").click();
    await expect(preview).toHaveText("Log scrubber");
    await panel.locator(".include").filter({ hasText: "open source" }).click();
    await expect(names).toHaveText(["Log scrubber"]);
    await shortcut(/^Review due/).click();
    await expect(names).toHaveCount(0);
    await expect(panel.locator(".include[aria-pressed=true]")).toContainText(
      "open source",
    );
    const search = p.getByLabel("Search ideas", { exact: true });
    const sort = p.getByLabel("Sort ideas");
    await search.fill("ledger");
    await sort.selectOption("Title");
    await button("Reset").click();
    await expect(search).toHaveValue("ledger");
    await expect(sort).toHaveValue("Title");
    await expect(names).toHaveText(["Pocket ledger"]);
    await search.clear();
    await sort.selectOption("Manual");
    await expect(shortcut(/^All ideas/)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(names).toHaveText(order);
    await shortcut(/^Review due/).focus();
    await p.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(panel).toBeHidden();
    await trigger.press("Enter");
    await p.keyboard.press("Tab");
    await expect(p.getByLabel("Sort ideas")).toBeFocused();
    await p.keyboard.press("Tab");
    await expect(shortcut(/^All ideas/)).toBeFocused();
    await trigger.click();
    await expect(panel).toBeHidden();
    const grip = p.locator(".grip");
    await expect(grip).toHaveCount(order.length);
    const { violations } = await new AxeBuilder({ page: p })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(violations.map((v) => [v.id, v.nodes[0].target])).toEqual([]);
    const point = async (n) => {
      const box = await grip.nth(n).boundingBox();
      return {
        x: Math.round(box.x + box.width / 2),
        y: Math.round(box.y + box.height / 2),
      };
    };
    const a = await point(0),
      b = await point(2);
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(b.x, b.y, { steps: 10 });
    await p.mouse.up();
    const dragged = [
      "Log scrubber",
      "Build timer",
      "Pocket ledger",
      ...order.slice(3),
    ];
    await expect(names).toHaveText(dragged);
    await p.reload();
    await expect(names).toHaveText(dragged);
    await p.evaluate(() => document.fonts.ready);
    await grip.first().focus();
    await p.keyboard.press("Space");
    await expect(p.locator(".moving")).toHaveCount(1);
    // Wait for the drag sensor to register the initial drop target.
    await expect(
      p.getByText(`Position 1 of ${order.length}`, { exact: true }),
    ).toHaveCount(1);
    // dnd-kit installs its keydown listener in a timer after pickup.
    await p.evaluate(
      () =>
        new Promise((resolve) =>
          setTimeout(() => requestAnimationFrame(resolve), 0),
        ),
    );
    await p.keyboard.press("ArrowDown");
    await expect(
      p.getByText(`Position 2 of ${order.length}`, { exact: true }),
    ).toHaveCount(1);
    await p.keyboard.press("Space");
    await expect(names.first()).toHaveText("Build timer");
    await p.getByLabel("Sort ideas").selectOption("Title");
    await expect(grip).toHaveCount(0);
    await p.getByLabel("Sort ideas").selectOption("Manual");
    await expect(names.first()).toHaveText("Build timer");
    await p.setViewportSize({ width: 375, height: 812 });
    const cdp = await context.newCDPSession(p);
    const start = await point(0),
      end = await point(1);
    async function touch(type, point) {
      await cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: point ? [point] : [],
      });
    }
    await touch("touchStart", start);
    for (let n = 1; n <= 8; n++)
      await touch("touchMove", {
        x: start.x,
        y: Math.round(start.y + ((end.y - start.y) * n) / 8),
      });
    await touch("touchEnd");
    await expect(names).toHaveText(dragged);
    await p.reload();
    await expect(names).toHaveText(dragged);
    await button("Changes").click();
    await expect(p.locator(".catchcount")).toHaveText("3 ideas · 4 edits");
    await expect(names.first()).toHaveText("Build timer");
    await button("Library").click();
    await p.locator(".feeditem").first().click();
    await expect(p).toHaveURL(root + "ideas/logs");
    await expect(p.locator(".detail h1")).toHaveText("Log scrubber");
    await p.goBack();
    await expect(names).toHaveText(dragged);
    await p.goForward();
    await expect(p.locator(".detail h1")).toHaveText("Log scrubber");
    await p.reload();
    await expect(p.locator(".detail h1")).toHaveText("Log scrubber");
    await p.goBack();
    await expect(names).toHaveText(dragged);
    await p.setViewportSize({ width: 1440, height: 910 });
    await p.getByRole("link", { name: "Open Log scrubber" }).click();
    await expect(p.locator(".detail")).toBeVisible();
    const rail = await p.locator(".detail-rail").boundingBox();
    const body = await p.locator(".report").boundingBox();
    expect(rail.x).toBeGreaterThan(body.x + body.width);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "build/prototype/review/idea-details.png" });
    const input = p.locator("input[type=file]");
    await input.setInputFiles({
      name: "invalid.png",
      mimeType: "image/png",
      buffer: Buffer.from("not an image"),
    });
    await expect(p.locator(".gallery [role=alert]")).toBeVisible();
    const buffer = await p.locator(".mock").first().screenshot();
    const choose = p.waitForEvent("filechooser");
    await button("Add mockup").click();
    await (
      await choose
    ).setFiles({ name: "wireframe.png", mimeType: "image/png", buffer });
    const thumb = p.locator('.gallery img[alt="wireframe.png"]');
    await expect(thumb).toBeVisible();
    await p.reload();
    await expect(thumb).toBeVisible();
    await thumb.click();
    await expect(p.locator("[role=dialog] img")).toBeVisible();
    await button("Close").click();
    await context.grantPermissions(["clipboard-write", "clipboard-read"], {
      origin: root,
    });
    await button("Copy idea link").click();
    const link = await p.evaluate(() => navigator.clipboard.readText());
    expect(link).toBe(root + "ideas/logs");
    const tab = await context.newPage();
    await tab.goto(link);
    await expect(
      tab.locator('.gallery img[alt="wireframe.png"]'),
    ).toBeVisible();
    await tab.close();
    await button("Delete wireframe.png").click();
    await button("Cancel").click();
    await expect(thumb).toBeVisible();
    await thumb.click();
    await button("Delete mockup").click();
    await p
      .getByRole("dialog")
      .getByRole("button", { name: "Delete mockup" })
      .click();
    await expect(thumb).toHaveCount(0);
    await expect(p.locator(".toast")).toHaveText("Mockup deleted");
    const fileCount = await p.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const req = indexedDB.open("idea-journal-m0-mockups");
        req.onsuccess = () => resolve(req.result);
      });
      const req = db.transaction("images").objectStore("images").count();
      return new Promise((resolve) => {
        req.onsuccess = () => {
          db.close();
          resolve(req.result);
        };
      });
    });
    expect(fileCount).toBe(0);
    await button("Delete mockup 1").click();
    await button("Delete mockup").click();
    await p.reload();
    await expect(p.locator(".gallery h2")).toContainText("1");
    await expect(p.locator(".gallery .mock")).toContainText("Ready to share");
    await expect(thumb).toHaveCount(0);
    await p.goto(root + "ideas/ledger");
    await expect(p.locator(".gallery h2")).toContainText("0");
    await input.setInputFiles({
      name: "sketch.png",
      mimeType: "image/png",
      buffer,
    });
    await expect(p.locator('.gallery img[alt="sketch.png"]')).toBeVisible();
    await p.goto(root + "browse?view=library");
    await p.locator(".feeditem").filter({ hasText: "Pocket ledger" }).click();
    await button("Delete sketch.png").click();
    await button("Delete mockup").click();
    await expect(p.locator(".gallery h2")).toContainText("0");
    await p.goto(root + "ideas/ledger");
    await expect(p.locator(".gallery h2")).toContainText("0");
    await p.goto(root + "ideas/missing");
    await expect(p.locator("h1")).toHaveText("Idea unavailable");
    await button("Go to library").click();
    await expect(p.locator(".reader")).toBeVisible();
    expect(errors).toEqual([]);
    console.log("Passed Reader order, history, mockup and shared link checks");
  } finally {
    await context.close();
  }
}
