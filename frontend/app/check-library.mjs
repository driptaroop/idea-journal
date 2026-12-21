import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

export async function library({ page, base, button, dialog }) {
  await page.setViewportSize({ width: 1280, height: 840 });
  const api = base + "/api/v1";
  const get = async (path) => {
    const response = await page.request.get(api + path);
    expect(response.ok()).toBe(true);
    return response.json();
  };
  const session = await get("/session");
  async function write(path, data, revision) {
    const headers = {
      "X-CSRF-Token": session.csrfToken,
      "Idempotency-Key": randomUUID(),
    };
    if (revision) headers["If-Match"] = JSON.stringify(String(revision));
    const res = await page.request.fetch(api + path, {
      method: revision ? "PATCH" : "POST",
      headers,
      data,
    });
    expect(res.ok(), path + " HTTP " + res.status()).toBe(true);
    return res.json();
  }
  const first = await write("/ideas", { title: "Workshop notes" });
  const second = await write("/ideas", { title: "Travel receipts" });
  const path = "/ideas/" + first.id;
  const peer = "/ideas/" + second.id;
  const tag = await write("/tags", { name: "Next steps" });
  const section = await write(path + "/sections", {
    name: "Prior notes",
    topic: "pricing",
    content: "Field notes",
    metrics: [{ label: "Price", value: 18, unit: "seat" }],
  });
  await write(path + "/findings", {
    sectionId: section.id,
    title: "Interview",
    content: "Per seat",
  });
  await page.goto(base + path);
  await page
    .getByRole("navigation", { name: "Idea details" })
    .getByRole("link", { name: /Research/ })
    .click();
  const note = page.locator("#finding-" + section.id);
  await expect(note).toContainText("1 linked finding");
  await expect(note.getByRole("button", { name: /Delete/ })).toHaveCount(0);
  await note.getByText("Edit finding").click();
  await dialog.getByLabel("Title", { exact: true }).fill("Revised pricing");
  await dialog.getByRole("button", { name: "Save finding" }).click();
  await expect(note).toContainText("Revised pricing");
  await page.reload();
  await expect(note).toContainText("18");
  const saved = await get(path);
  expect(saved.findings[0].sectionId).toBe(section.id);
  expect(saved.sections[0].metrics).toEqual(section.metrics);

  const bar = page.locator(".batch-bar");
  const check = async (item) =>
    page.getByLabel("Select " + item.title, { exact: true }).check();
  async function edit(mode, value, conflict = false) {
    await page.goto(base + "/browse");
    await check(first);
    await check(second);
    if (conflict) await write(peer, { summary: "Newer edit" }, second.revision);
    const label =
      mode === "status" ? "Status" : mode === "add_tags" ? "Tag" : "More";
    await bar.getByRole("button", { name: label, exact: true }).click();
    await bar.getByLabel("Bulk action").selectOption(mode);
    await bar.getByLabel("Action value").selectOption(value);
    await bar.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(
      page.getByText(
        conflict ? /1 of 2 saved.*Travel receipts/ : /2 of 2 saved/,
      ),
    ).toBeVisible();
    await expect(bar).toHaveCount(0);
  }
  await edit("status", "built", true);
  expect((await get(path)).status).toBe("built");
  expect(await get(peer)).toMatchObject({
    status: "initial",
    summary: "Newer edit",
  });
  await edit("priority", "urgent");
  await edit("favorite", "yes");
  await edit("add_tags", tag.id);
  for (const id of [path, peer])
    expect(await get(id)).toMatchObject({
      favorite: true,
      priority: "urgent",
      tagIds: [tag.id],
    });
  await edit("remove_tags", tag.id);
  await edit("priority", "");
  await page.reload();
  for (const id of [path, peer]) {
    const row = await get(id);
    expect(row.tagIds).toEqual([]);
    expect(row.priority ?? null).toBeNull();
  }
  await check(first);
  await bar.getByRole("button", { name: "More" }).click();
  await bar.getByLabel("This page").check();
  await expect(
    page.locator(".live-library input.select-idea:not(:checked)"),
  ).toHaveCount(0);
  await bar.getByLabel("This page").click();
  await expect(bar).toHaveCount(0);

  await button("Filters").click();
  await button("Manage tags").click();
  await dialog.getByLabel("Name", { exact: true }).fill("To consolidate");
  await dialog.getByLabel("Color (optional)").fill("#234567");
  await button("Save tag").click();
  await expect(dialog).toHaveCount(0);
  const choose = async (name, action) => {
    await button("Manage tags").click();
    await dialog
      .getByRole("combobox", { name: "Tag", exact: true })
      .selectOption({ label: name + " (0)" });
    await dialog.getByLabel("Action").selectOption(action);
  };
  await choose("To consolidate", "merge");
  await dialog.getByLabel("Destination").selectOption(tag.id);
  await button("Merge tags").click();
  await expect(dialog).toHaveCount(0);
  await choose("Next steps", "delete");
  await button("Permanently delete tag").click();
  await expect(dialog).toHaveCount(0);
  const names = (await get("/tags")).items.map((t) => t.name);
  expect(names).not.toContain("Next steps");
  expect(names).not.toContain("To consolidate");
  console.log(
    "Passed linked research, concurrent bulk edits, tag creation, merge and removal.",
  );
}
