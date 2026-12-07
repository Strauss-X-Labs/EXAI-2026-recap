// apps-script/Code.gs, run in Node against fake Google services.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { loadAppsScript, PAGES } from "./_source.mjs";

const fishing = PAGES.fishing, forum = PAGES["forum-2027"];
const FV = fishing.content.meta.version, RV = forum.content.meta.version;
const N = fishing.content.stations.length;
const dev = (i) => i.toString(16).padStart(32, "0");
const bits = (n) => "1".repeat(n) + "0".repeat(N - n);
const fish = (i, n, s = n * 12) => ({ p: "fishing", v: FV, d: dev(i), s, a: bits(n) });
const fmt = (i, extra = {}) => ({ p: "forum", v: RV, d: dev(i), k: "formats", f: ["uc", "ho"], g: "uc", b: "dr", w: "כבר יש", x: ["רעיון"], ...extra });
const plain = (x) => JSON.parse(JSON.stringify(x));

describe("contract with the pages", () => {
  const s = loadAppsScript();
  test("fishing numbers match the fishing page", () => {
    assert.equal(s.CONFIG.fishing.stations, N);
    assert.equal(s.CONFIG.fishing.base, fishing.content.meta.base);
    assert.equal(s.CONFIG.fishing.bonusMax, fishing.content.meta.bonusMax);
    assert.equal(s.CONFIG.fishing.minCompare, fishing.config.minCompare);
  });
  test("forum ids and limits match the forum page", () => {
    assert.deepEqual(plain(s.CONFIG.forum.formats), forum.content.formats.map((f) => f.id));
    assert.equal(s.CONFIG.forum.maxTopics, forum.content.meta.maxTopics);
    assert.equal(s.CONFIG.forum.maxFormats, forum.content.meta.maxFormats);
    assert.equal(s.CONFIG.forum.maxIdeas, forum.content.meta.maxIdeas);
  });
  test("GET with no page says the service is up, and nothing else", () => {
    assert.deepEqual(s.get({}), { ok: true, service: "exai-2026-recap" });
  });
});

describe("fishing: validation rejects anything unexpected and writes nothing", () => {
  const cases = [
    ["not json", "{oops"],
    ["unknown page", { ...fish(1, 3), p: "other" }],
    ["extra field (a name)", { ...fish(1, 3), name: "דנה" }],
    ["missing score", { p: "fishing", v: FV, d: dev(1), a: bits(3) }],
    ["short answers", { ...fish(1, 3), a: "0101" }],
    ["device not hex", { ...fish(1, 3), d: "x".repeat(32) }],
    ["bad version", { ...fish(1, 3), v: "latest" }],
    ["score too high for the catches", fish(1, 2, 31)],
    ["score too low for the catches", fish(1, 2, 19)],
    ["fractional score", fish(1, 2, 24.5)],
  ];
  for (const [name, body] of cases) {
    test(name, () => {
      const s = loadAppsScript();
      assert.equal(s.post(body).ok, false);
      assert.ok(!s.sheets.fishing || s.sheets.fishing.rows.length <= 1, "nothing written");
    });
  }
});

describe("fishing: storage and the reply", () => {
  test("header once, then one row per submission, with only time, device, version, score and catches", () => {
    const s = loadAppsScript();
    s.post(fish(1, 2));
    s.post(fish(1, 5));
    const rows = s.sheets.fishing.rows;
    assert.equal(rows.length, 3);
    assert.deepEqual(plain(rows[0]), plain(s.HEADERS.fishing));
    assert.equal(rows[2].length, 4 + N);
    assert.equal(rows[2].slice(4).join(""), bits(5));
  });
  test("below minCompare: counted, but no average", () => {
    const s = loadAppsScript();
    const r = s.post(fish(1, 3));
    assert.deepEqual(r, { ok: true, n: 1, avg: null, beat: null, rate: null });
  });
  test("one device = one player, latest wins; average, beat and per-station rate", () => {
    const s = loadAppsScript();
    for (let i = 1; i <= 4; i++) s.post(fish(i, i)); // scores 12, 24, 36, 48
    s.post(fish(1, 0, 0)); // device 1 plays again: 0
    const r = s.post(fish(9, 5)); // 60
    assert.equal(r.n, 5);
    assert.equal(r.avg, (0 + 24 + 36 + 48 + 60) / 5);
    assert.equal(r.beat, 1);
    assert.equal(r.rate.length, N);
    assert.equal(r.rate[0], 0.8);
    assert.equal(r.rate[N - 1], 0);
    assert.deepEqual(Object.keys(r).sort(), ["avg", "beat", "n", "ok", "rate"]);
  });
  test("other versions are kept but not counted", () => {
    const s = loadAppsScript();
    for (let i = 1; i <= 6; i++) s.post({ ...fish(i, 3), v: "0.9.0" });
    assert.equal(s.post(fish(7, 3)).n, 1);
  });
  test("rate limit", () => {
    const now = Math.floor(Date.now() / 60000);
    const s = loadAppsScript({ cache: { ["rate:" + now]: "300", ["rate:" + (now + 1)]: "300" } });
    assert.equal(s.post(fish(1, 3)).error, "busy");
  });
});

describe("forum: topics come from the sheet", () => {
  test("trimmed, unique, non-empty, at most 8", () => {
    const s = loadAppsScript();
    s.setTopics([" סוכנים ", "", "סוכנים", "ממשל AI"].concat(Array.from({ length: 10 }, (_, i) => "t" + i)));
    const r = s.get({ p: "forum", q: "topics", v: RV });
    assert.deepEqual(plain(r.topics).slice(0, 2), ["סוכנים", "ממשל AI"]);
    assert.equal(r.topics.length, 8);
  });
  test("a vote must name current topics, at most maxTopics", () => {
    const s = loadAppsScript();
    s.setTopics(["a", "b", "c"]);
    const vote = (t) => s.post({ p: "forum", v: RV, d: dev(1), k: "topics", t });
    assert.equal(vote(["z"]).ok, false);
    assert.equal(vote(["a", "b", "c"]).ok, false);
    assert.equal(vote(["a", "a"]).ok, false);
    assert.equal(vote([]).ok, false);
    assert.equal(vote(["a", "c"]).ok, true);
  });
});

describe("forum: format votes are validated", () => {
  const cases = [
    ["extra field", fmt(1, { name: "x" })],
    ["unknown format", fmt(1, { f: ["uc", "zz"] })],
    ["too many formats", fmt(1, { f: ["uc", "vd", "ex", "ig", "pn", "rt"] })],
    ["duplicate formats", fmt(1, { f: ["uc", "uc"] })],
    ["gold not picked", fmt(1, { g: "vd" })],
    ["bin is a picked one", fmt(1, { b: "uc" })],
    ["why without a bin", fmt(1, { b: "", w: "למה" })],
    ["why too long", fmt(1, { w: "x".repeat(201) })],
    ["too many ideas", fmt(1, { x: Array(6).fill("i") })],
    ["empty idea", fmt(1, { x: ["  "] })],
    ["unknown kind", fmt(1, { k: "other" })],
    ["device missing", { ...fmt(1), d: undefined }],
  ];
  for (const [name, body] of cases) {
    test(name, () => {
      const s = loadAppsScript();
      assert.equal(s.post(body).ok, false);
      assert.ok(!s.sheets.forum_votes || s.sheets.forum_votes.rows.length <= 1, "nothing written");
    });
  }
  test("stored as one JSON cell, safe from formulas", () => {
    const s = loadAppsScript();
    assert.equal(s.post(fmt(1, { x: ["=HYPERLINK(\"x\")"] })).ok, true);
    const row = s.sheets.forum_votes.rows[1];
    assert.equal(row.length, 5);
    assert.equal(row[3], "formats");
    assert.match(row[4], /^\{/);
  });
});

describe("forum: results", () => {
  test("latest vote per device and kind, texts without who wrote them", () => {
    const s = loadAppsScript();
    s.setTopics(["a", "b", "c"]);
    s.post({ p: "forum", v: RV, d: dev(1), k: "topics", t: ["a", "b"] });
    s.post({ p: "forum", v: RV, d: dev(2), k: "topics", t: ["a"] });
    s.post({ p: "forum", v: RV, d: dev(2), k: "topics", t: ["c"] }); // changed their mind
    s.post(fmt(1));
    s.post(fmt(2, { f: ["uc"], g: "", b: "", w: "", x: [] }));
    s.post(fmt(3, { f: ["ho", "dm"], g: "dm", b: "pn", w: "ארוך מדי", x: ["האקתון", "קפה"] }));
    const r = s.get({ p: "forum", q: "results", v: RV });
    assert.equal(r.nt, 2);
    assert.deepEqual(r.topicCounts, { a: 1, b: 1, c: 1 });
    assert.equal(r.n, 3);
    assert.deepEqual(r.formats, { uc: 2, ho: 2, dm: 1 });
    assert.deepEqual(r.gold, { uc: 1, dm: 1 });
    assert.deepEqual(r.bin, { dr: 1, pn: 1 });
    assert.deepEqual(plain(r.whys), [["dr", "כבר יש"], ["pn", "ארוך מדי"]]);
    assert.deepEqual(plain(r.ideas), ["רעיון", "האקתון", "קפה"]);
    assert.doesNotMatch(JSON.stringify(r), new RegExp(dev(1)));
  });
  test("renaming a topic in the sheet drops its votes", () => {
    const s = loadAppsScript();
    s.setTopics(["a", "b"]);
    s.post({ p: "forum", v: RV, d: dev(1), k: "topics", t: ["a"] });
    s.setTopics(["a2", "b"]);
    const r = s.get({ p: "forum", q: "results", v: RV });
    assert.equal(r.nt, 0);
    assert.deepEqual(plain(r.topics), ["a2", "b"]);
  });
  test("a new vote clears the short results cache", () => {
    const s = loadAppsScript();
    assert.equal(s.get({ p: "forum", q: "results", v: RV }).n, 0);
    s.post(fmt(1));
    assert.equal(s.get({ p: "forum", q: "results", v: RV }).n, 1);
  });
  test("results need a valid version", () => {
    assert.equal(loadAppsScript().get({ p: "forum", q: "results", v: "x" }).ok, false);
  });
});
