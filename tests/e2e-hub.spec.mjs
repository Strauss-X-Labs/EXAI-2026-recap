// The hub: lists every page and links to it, with no network at all.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { pathToFileURL } from "node:url";
import { hub } from "./_source.mjs";
import { guard, check } from "./_e2e.mjs";

test.beforeEach(async ({ page }, info) => guard(page, info));
test.afterEach(async ({}, info) => check(info));

test("one working link per page", async ({ page }) => {
  await page.goto(pathToFileURL(hub.path).href);
  await expect(page.locator("a.card")).toHaveCount(hub.content.pages.length);
  await page.locator("a.card").first().click();
  await expect(page).toHaveURL(new RegExp(`/${hub.content.pages[0].dir}/index\\.html$`));
});

test("accessibility: no serious axe violations", async ({ page }) => {
  await page.goto(pathToFileURL(hub.path).href);
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => v.id)).toEqual([]);
});
