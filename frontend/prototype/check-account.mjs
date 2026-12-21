import { expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

export async function checkAccount(browser, root) {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
    hasTouch: true,
    colorScheme: "light",
  });
  const p = await context.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.setDefaultTimeout(7500);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const account = p.getByRole("button", { name: /Alex Morgan account/ });
  const tags = p.getByRole("combobox", { name: "Tags", exact: true });
  async function audit() {
    const { violations } = await new AxeBuilder({ page: p })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      violations.map((v) => [
        v.id,
        v.nodes[0].target,
        v.nodes[0].failureSummary,
      ]),
    ).toEqual([]);
  }
  try {
    await p.goto(root + "browse");
    await expect(button("Library")).toHaveAttribute("aria-pressed", "true");
    const theme = p.getByLabel("Theme", { exact: true });
    await p.evaluate(() => {
      window.fades = [];
      document.addEventListener("animationstart", (event) => {
        if (event.pseudoElement.startsWith("::view-transition-old"))
          window.fades.push(
            getComputedStyle(document.documentElement, event.pseudoElement)
              .animationDuration,
          );
      });
    });
    await theme.selectOption("dark");
    await expect.poll(() => p.evaluate(() => window.fades)).toContain("0.2s");
    await p.emulateMedia({ reducedMotion: "reduce" });
    await theme.selectOption("light");
    await expect.poll(() => p.evaluate(() => window.fades)).toContain("0.125s");
    await theme.selectOption("system");
    await button("Changes").click();
    await p.reload();
    await expect(button("Changes")).toHaveAttribute("aria-pressed", "true");
    await p.getByRole("link", { name: "About", exact: true }).click();
    await p.getByRole("link", { name: "Browse", exact: true }).click();
    await expect(button("Library")).toHaveAttribute("aria-pressed", "true");
    await p.goto(root + "ideas/ledger");
    await button("Edit idea").click();
    await tags.fill("sour");
    await expect(
      p.getByRole("option", { name: "open source", exact: true }),
    ).toBeVisible();
    await p.screenshot({ path: "build/prototype/review/tags.png" });
    await audit();
    await tags.press("ArrowDown");
    await tags.press("Enter");
    await expect(button("Remove tag open source")).toBeVisible();
    await tags.fill("RUST");
    await tags.press("Enter");
    await expect(p.locator(".tag-chip")).toHaveCount(3);
    await button("Remove tag CLI").click();
    await tags.fill("Weekend project,reading,");
    await expect(button("Remove tag Weekend project")).toBeVisible();
    await tags.press("Backspace");
    await expect(button("Remove tag reading")).toHaveCount(0);
    await p.setViewportSize({ width: 375, height: 812 });
    await tags.fill("we");
    await p.getByRole("option", { name: "web", exact: true }).tap();
    await expect(button("Remove tag web")).toBeVisible();
    await tags.press("Escape");
    await expect(p.getByRole("dialog")).toBeVisible();
    await expect(p.getByRole("listbox")).toHaveCount(0);
    await button("Save changes").click();
    await expect(p.getByRole("dialog")).toHaveCount(0);
    await p.reload();
    await expect(p.locator(".report .tags span")).toHaveText([
      "Rust",
      "open source",
      "Weekend project",
      "web",
    ]);
    const second = await context.newPage();
    await second.goto(root);
    await expect(second.locator(".home-page")).toBeVisible();
    await account.tap();
    await expect(p.getByRole("menu")).toContainText("Alex Morgan");
    await p.screenshot({ path: "build/prototype/review/account.png" });
    await audit();
    await p.getByRole("menuitem", { name: "Log out" }).tap();
    await expect(p.locator(".signed-out")).toBeVisible();
    await expect(second.locator(".signed-out")).toBeVisible();
    await p.goto(root + "ideas/ledger");
    await expect(p.locator(".signed-out")).toBeVisible();
    await expect(p.locator(".detail")).toHaveCount(0);
    await expect(p.locator(".signed-out h1")).toHaveText(
      "Idea Journal",
    );
    const symbol = p.locator(".signed-out .bookwing:visible");
    await expect(symbol).toHaveAttribute("src", "/symbol-color.svg");
    await p.emulateMedia({ colorScheme: "dark" });
    await expect(symbol).toHaveAttribute("src", "/symbol-reverse.svg");
    await button("Sign in as Alex Morgan").click();
    await expect(p.locator(".home-page")).toBeVisible();
    expect(errors).toEqual([]);
    console.log(
      "Passed theme motion, tag autocomplete, account and logout checks",
    );
  } finally {
    await context.close();
  }
}
