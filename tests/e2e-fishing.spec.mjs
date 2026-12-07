// "חכות, לא דגים" end to end: the real file in a real browser, phone and desktop.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { PAGES } from "./_source.mjs";
import { guard, check, ENDPOINT, loadAppsScript } from "./_e2e.mjs";

const P = PAGES.fishing, C = P.content, N = C.stations.length;
const LOCAL = P.variantUrl("");
const LIVE = P.variantUrl(ENDPOINT);
const dev = (i) => i.toString(16).padStart(32, "f");

test.use({ reducedMotion: "reduce" }); // fish stand still, so clicks are deterministic

async function play(page, rightAnswers) {
  await page.getByRole("button", { name: "לזרוק חכה" }).click();
  for (let i = 0; i < N; i++) {
    await expect(page.locator("#qtext")).toHaveText(C.stations[i].q);
    await page.locator(`.fish[data-k="${i < rightAnswers ? 0 : 1}"]`).click();
    await expect(page.locator("#fb")).toHaveClass(/show/);
    await page.locator("#next").click();
  }
  await expect(page.locator("#end")).toBeVisible();
}

test.describe("not connected (no endpoint)", () => {
  test.beforeEach(async ({ page }, info) => guard(page, info));
  test.afterEach(async ({}, info) => check(info));

  test("full game: pick a pilot, play every station, see the rank and the review", async ({ page }) => {
    await page.goto(LOCAL);
    await expect(page.locator("#homeCount")).toHaveText(String(N));
    await expect(page.locator("#privacyLocal")).toBeVisible();
    await page.getByRole("radio", { name: C.pilots[1].name }).click();
    await expect(page.getByRole("radio", { name: C.pilots[1].name })).toHaveAttribute("aria-checked", "true");
    await play(page, N);
    const score = Number(await page.locator("#score").textContent());
    expect(score).toBeGreaterThanOrEqual(N * C.meta.base);
    expect(score).toBeLessThanOrEqual(N * (C.meta.base + C.meta.bonusMax));
    await expect(page.locator("#scoreLine")).toContainText(`${N} מתוך ${N}`);
    await expect(page.locator("#review > div")).toHaveCount(N);
    await expect(page.locator("#takeaways > div")).toHaveCount(C.takeaways.length);
    await expect(page.locator(".lr.me")).toContainText(C.pilots[1].name);
    await expect(page.locator("#cmp")).toBeHidden();
    await expect(page.locator("#card")).toHaveAttribute("src", /^blob:/);
  });

  test("a wrong catch shows the right answer", async ({ page }) => {
    await page.goto(LOCAL);
    await page.getByRole("button", { name: "לזרוק חכה" }).click();
    await page.locator('.fish[data-k="1"]').click();
    await expect(page.locator("#fbh")).toHaveText("הדג הזה ברח");
    await expect(page.locator("#fbp")).toContainText(C.stations[0].a[0]);
    await expect(page.locator("#sc")).toHaveText("0");
  });

  test("without an endpoint, only the two local preferences are stored", async ({ page }) => {
    await page.goto(LOCAL);
    await page.getByRole("radio", { name: C.pilots[2].name }).click();
    await play(page, 3);
    await page.locator("#why").fill("ב-2027 אני מתנסה ראשון");
    await page.reload();
    const keys = await page.evaluate(() => Object.keys(localStorage).sort());
    expect(keys).toEqual(["exai.pilot", "exai.whynot"]);
    await expect(page.getByRole("radio", { name: C.pilots[2].name })).toHaveAttribute("aria-checked", "true");
  });

  test("again starts a clean round", async ({ page }) => {
    await page.goto(LOCAL);
    await play(page, 2);
    await page.getByRole("button", { name: "עוד סיבוב" }).click();
    await expect(page.locator("#st")).toHaveText("1");
    await expect(page.locator("#sc")).toHaveText("0");
    await expect(page.locator("#end")).toBeHidden();
  });

  test("accessibility: no serious axe violations, home and end", async ({ page }) => {
    await page.goto(LOCAL);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const a = await new AxeBuilder({ page }).analyze();
    expect(a.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => v.id)).toEqual([]);
    await play(page, 5);
    const b = await new AxeBuilder({ page }).exclude(".fish").analyze();
    expect(b.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => v.id)).toEqual([]);
  });
});

test.describe("connected to the sheet (Code.gs as a mock backend)", () => {
  test.afterEach(async ({}, info) => check(info));

  const seeded = (n) => {
    const b = loadAppsScript();
    for (let i = 1; i <= n; i++) b.post({ p: "fishing", v: C.meta.version, d: dev(i), s: i * 10, a: "1".repeat(i).padEnd(N, "0") });
    return b;
  };

  test("nothing is sent until the player clicks", async ({ page }, info) => {
    await guard(page, info, { backend: seeded(6) });
    await page.goto(LIVE);
    await expect(page.locator("#privacyCompare")).toBeVisible();
    await play(page, 4);
    await page.waitForTimeout(300);
    expect(info.calls).toHaveLength(0);
    await expect(page.locator("#cmpBtn")).toBeVisible();
  });

  test("compare: sends page, version, device id, score and catches, then shows the community", async ({ page }, info) => {
    await guard(page, info, { backend: seeded(6) });
    await page.goto(LIVE);
    await play(page, 4);
    await page.locator("#why").fill("טקסט שנשאר כאן");
    await page.getByRole("button", { name: "הראו לי איך אני למול כולם" }).click();
    await expect(page.locator("#cmpStatus")).toContainText("הממוצע בקהילה");
    await expect(page.locator("#cmpStatus")).toContainText("מתוך 7");
    expect(info.calls).toHaveLength(1);
    expect(info.calls[0].type).toMatch(/^text\/plain/);
    const body = JSON.parse(info.calls[0].body);
    expect(Object.keys(body).sort()).toEqual(["a", "d", "p", "s", "v"]);
    expect(body).toMatchObject({ p: "fishing", v: C.meta.version, a: "1111".padEnd(N, "0") });
    expect(body.d).toMatch(/^[0-9a-f]{32}$/);
    expect(info.calls[0].body).not.toContain("טקסט שנשאר כאן");
    await expect(page.locator("#review .pct")).toHaveCount(N);
  });

  test("below the threshold: saved, no comparison yet", async ({ page }, info) => {
    await guard(page, info, { backend: seeded(2) });
    await page.goto(LIVE);
    await play(page, 1);
    await page.locator("#cmpBtn").click();
    await expect(page.locator("#cmpStatus")).toContainText(`ההשוואה תופיע מ-${P.config.minCompare} דייגים`);
    await expect(page.locator("#cmpBtn")).toHaveText("לבדוק שוב");
  });

  test("offline: the result stays and the button can retry", async ({ page }, info) => {
    await guard(page, info, { backend: seeded(6), down: true });
    await page.goto(LIVE);
    await play(page, 2);
    await page.locator("#cmpBtn").click();
    await expect(page.locator("#cmpStatus")).toContainText("לא הצלחנו להתחבר");
    await expect(page.locator("#cmpBtn")).toBeEnabled();
  });
});

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });
  test.beforeEach(async ({ page }, info) => guard(page, info));
  test.afterEach(async ({}, info) => check(info));

  test("fish swim, and a moving fish can still be caught", async ({ page }) => {
    await page.goto(LOCAL);
    await page.getByRole("button", { name: "לזרוק חכה" }).click();
    const fish = page.locator('.fish[data-k="0"]');
    const a = await fish.evaluate((el) => el.style.transform);
    await page.waitForTimeout(400);
    const b = await fish.evaluate((el) => el.style.transform);
    expect(a).not.toBe(b);
    await fish.dispatchEvent("click");
    await expect(page.locator("#fbh")).toContainText("תפסת");
  });
});
