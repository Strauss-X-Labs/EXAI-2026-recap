// "בונים יחד את 2027" end to end: the real file in a real browser, phone and desktop.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { PAGES } from "./_source.mjs";
import { guard, check, ENDPOINT, loadAppsScript } from "./_e2e.mjs";

const P = PAGES["forum-2027"], C = P.content, V = C.meta.version;
const LOCAL = P.variantUrl("");
const LIVE = P.variantUrl(ENDPOINT);
const TOPICS = ["סוכנים בארגון", "ממשל AI", "מדידת ערך", "AI Hub"];
const name = (id) => C.formats.find((f) => f.id === id).name;
const fmtBtn = (page, id) => page.locator(`.op[data-k="m"][data-id="${id}"]`);
const serious = (r) => r.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => v.id);

test.describe("not connected (no endpoint)", () => {
  test.beforeEach(async ({ page }, info) => guard(page, info));
  test.afterEach(async ({}, info) => check(info));

  test("says it is not connected, and cannot send", async ({ page }) => {
    await page.goto(LOCAL);
    await expect(page.locator("#noSend")).toBeVisible();
    await expect(page.locator("#tempty")).toBeVisible();
    await expect(page.locator("#send")).toBeDisabled();
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  });

  test("formats: five at most, gold on a pick, bin on a non-pick", async ({ page }) => {
    await page.goto(LOCAL + "#formats");
    const ids = C.formats.map((f) => f.id);
    for (const id of ids.slice(0, C.meta.maxFormats)) await fmtBtn(page, id).click();
    await expect(page.locator("#cnt")).toHaveText(`${C.meta.maxFormats} מתוך ${C.meta.maxFormats}`);
    await expect(fmtBtn(page, ids[C.meta.maxFormats])).toBeDisabled();
    await page.getByRole("button", { name: `קלף זהב: ${name(ids[0])}` }).click();
    await expect(page.locator("#mg")).toContainText(name(ids[0]));
    await page.getByRole("button", { name: `לפח: ${name(ids.at(-1))}` }).click();
    await expect(page.locator("#why")).toBeVisible();
    await fmtBtn(page, ids[0]).click(); // dropping the gold pick clears gold
    await expect(page.locator("#mg")).toContainText("עוד לא סומן");
  });

  test("a results address shows the host tabs and an honest empty state", async ({ page }) => {
    await page.goto(LOCAL + "#results");
    await expect(page.getByRole("button", { name: "תוצאות: נושאים" })).toBeVisible();
    await expect(page.locator("#rNote")).toBeVisible();
    await expect(page.locator(".slot.empty")).toHaveCount(C.meta.slots);
    await expect(page.locator("#bar")).toBeHidden();
  });

  test("accessibility: no serious axe violations", async ({ page }) => {
    await page.goto(LOCAL);
    expect(serious(await new AxeBuilder({ page }).analyze())).toEqual([]);
    await page.goto(LOCAL + "#formats");
    expect(serious(await new AxeBuilder({ page }).analyze())).toEqual([]);
    await page.goto(LOCAL + "#results");
    expect(serious(await new AxeBuilder({ page }).analyze())).toEqual([]);
  });
});

test.describe("connected to the sheet (Code.gs as a mock backend)", () => {
  test.afterEach(async ({}, info) => check(info));
  const backend = () => { const b = loadAppsScript(); b.setTopics(TOPICS); return b; };

  test("topics load from the sheet; a vote sends only page, version, device, kind and topics", async ({ page }, info) => {
    await guard(page, info, { backend: backend() });
    await page.goto(LIVE);
    await expect(page.locator('#ot .op')).toHaveCount(TOPICS.length);
    expect(info.calls.every((c) => c.method === "GET" && !/[0-9a-f]{32}/.test(c.url))).toBe(true);
    await page.getByRole("button", { name: `(1) ${TOPICS[0]}` }).click();
    await page.getByRole("button", { name: `(3) ${TOPICS[2]}` }).click();
    await expect(page.getByRole("button", { name: `(2) ${TOPICS[1]}` })).toBeDisabled();
    await page.locator("#send").click();
    await expect(page.locator("#tdone")).toBeVisible();
    const post = info.calls.filter((c) => c.method === "POST");
    expect(post).toHaveLength(1);
    expect(post[0].type).toMatch(/^text\/plain/);
    const body = JSON.parse(post[0].body);
    expect(Object.keys(body).sort()).toEqual(["d", "k", "p", "t", "v"]);
    expect(body).toMatchObject({ p: "forum", v: V, k: "topics", t: [TOPICS[0], TOPICS[2]] });
  });

  test("formats vote, then the host screen shows it", async ({ page }, info) => {
    const b = backend();
    await guard(page, info, { backend: b });
    await page.goto(LIVE + "#formats");
    for (const id of ["uc", "ho", "dm"]) await fmtBtn(page, id).click();
    await page.getByRole("button", { name: `קלף זהב: ${name("ho")}` }).click();
    await page.getByRole("button", { name: `לפח: ${name("pn")}` }).click();
    await page.locator("#why").fill("ארוך מדי");
    await page.locator("#bl input").first().fill("האקתון של חצי שעה");
    await page.locator("#send").click();
    await expect(page.locator("#done")).toBeVisible();
    const body = JSON.parse(info.calls.find((c) => c.method === "POST").body);
    expect(body).toMatchObject({ k: "formats", f: ["uc", "ho", "dm"], g: "ho", b: "pn", w: "ארוך מדי", x: ["האקתון של חצי שעה"] });

    await page.goto(LIVE + "#results");
    await expect(page.locator("#total")).toContainText("1");
    await expect(page.locator(".slot:not(.empty)")).toHaveCount(3);
    await expect(page.locator("#gl")).toContainText(name("ho"));
    await expect(page.locator("#whys")).toContainText("ארוך מדי");
    await expect(page.locator("#ideas")).toContainText("האקתון של חצי שעה");
  });

  test("results keep refreshing", async ({ page }, info) => {
    const b = backend();
    await guard(page, info, { backend: b });
    await page.goto(LIVE + "#topics-results");
    await expect(page.locator("#tbars .tb")).toHaveCount(TOPICS.length);
    await expect(page.locator("#ttotal")).toContainText("0");
    b.post({ p: "forum", v: V, d: "a".repeat(32), k: "topics", t: [TOPICS[3]] });
    await expect(page.locator("#ttotal")).toContainText("1", { timeout: 12000 });
    await expect(page.locator("#tbars .tb").first()).toContainText(TOPICS[3]);
  });

  test("send fails gracefully when offline", async ({ page }, info) => {
    await guard(page, info, { backend: backend(), down: true });
    await page.goto(LIVE + "#formats");
    await fmtBtn(page, "uc").click();
    await page.locator("#send").click();
    await expect(page.locator("#saved")).toContainText("השליחה לא הצליחה");
    await expect(page.locator("#send")).toBeEnabled();
  });
});
