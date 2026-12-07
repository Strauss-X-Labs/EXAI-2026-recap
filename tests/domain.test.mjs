// Domain logic, run in Node with no browser. Same code that ships.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PAGES } from "./_source.mjs";

const plain = (x) => JSON.parse(JSON.stringify(x));

describe("fishing domain", () => {
  const D = PAGES.fishing.loadDomain();
  const C = PAGES.fishing.content;
  const meta = { seconds: 20, base: 10, bonusMax: 5 };

  test("max score is stations × (base + bonus)", () => {
    assert.equal(D.maxScore(C), C.stations.length * (C.meta.base + C.meta.bonusMax));
  });
  test("points: base plus a bonus for time left, clamped", () => {
    assert.equal(D.points(20, meta), 15);
    assert.equal(D.points(10, meta), 13); // 2.5 rounds up
    assert.equal(D.points(0, meta), 10);
    assert.equal(D.points(-3, meta), 10);
    assert.equal(D.points(99, meta), 15);
  });
  test("rank by share of the max score", () => {
    assert.equal(D.rankFor(195, 195, C.ranks).title, C.ranks[0].title);
    assert.equal(D.rankFor(0, 195, C.ranks).title, C.ranks.at(-1).title);
    assert.equal(D.rankFor(0.6 * 195, 195, C.ranks).min, 0.6);
    assert.throws(() => D.rankFor(1, 10, [{ min: 0.5 }]), RangeError);
  });
  test("lanes: one per fish, inside the sea", () => {
    for (const n of [2, 3, 4, 5]) {
      const l = D.lanes(n);
      assert.equal(l.length, n);
      l.forEach((x) => assert.ok(x.top > 0 && x.top < 100 && x.left >= 0 && x.left < 100));
      assert.equal(new Set(l.map((x) => x.top)).size, n, "no two fish in the same lane");
    }
  });
  test("encode: one bit per station, missing = 0", () => {
    assert.equal(D.encode([{ ok: true }, { ok: false }, { ok: true }], 5), "10100");
    assert.equal(D.hits("10100"), 2);
  });
  test("leaderboard: highest first, a tie goes to me", () => {
    const rows = D.leaderboard("bot", 50, [{ id: "owl", score: 50 }, { id: "fish", score: 80 }]);
    assert.deepEqual(plain(rows.map((r) => r.id)), ["fish", "bot", "owl"]);
  });
  test("fill keeps unknown placeholders", () => {
    assert.equal(D.fill("{a} and {b}", { a: 1 }), "1 and {b}");
  });
  test("compare: null below the threshold, percentages above it", () => {
    assert.equal(D.compare(50, { n: 3, avg: null, beat: null, rate: null }), null);
    const c = D.compare(120, { n: 8, avg: 97.5, beat: 0.714, rate: [1, 0.5, 0.125] });
    assert.deepEqual(plain(c.rates), [100, 50, 13]);
    assert.equal(c.beat, 71);
    assert.equal(c.above, true);
    assert.match(c.message, /97\.5/);
    assert.doesNotMatch(c.message, /!/);
  });
});

describe("forum domain", () => {
  const D = PAGES["forum-2027"].loadDomain();
  const F = PAGES["forum-2027"].content.formats;

  test("pick up to max formats", () => {
    let s = D.emptyForm();
    for (const id of ["uc", "vd", "ex"]) s = D.toggleFormat(s, id, 2);
    assert.deepEqual(plain(s.sel), ["uc", "vd"]);
    s = D.toggleFormat(s, "uc", 2);
    assert.deepEqual(plain(s.sel), ["vd"]);
  });
  test("gold only on a picked format, bin only on one that is not", () => {
    let s = D.toggleFormat(D.emptyForm(), "uc", 5);
    assert.equal(D.toggleGold(s, "vd").gold, "");
    s = D.toggleGold(s, "uc");
    assert.equal(s.gold, "uc");
    assert.equal(D.toggleBin(s, "uc").bin, "");
    s = D.toggleBin(s, "dr");
    assert.equal(s.bin, "dr");
    s = D.toggleFormat(s, "dr", 5); // picking the binned one clears the bin
    assert.equal(s.bin, "");
    s = D.toggleFormat(s, "uc", 5); // dropping the gold one clears gold
    assert.equal(s.gold, "");
  });
  test("topics: toggle up to max, and drop ones that left the list", () => {
    let t = D.toggleTopic([], "a", 2);
    t = D.toggleTopic(t, "b", 2);
    t = D.toggleTopic(t, "c", 2);
    assert.deepEqual(plain(t), ["a", "b"]);
    assert.deepEqual(plain(D.keepTopics(t, ["b", "c"])), ["b"]);
  });
  test("payload: trimmed, why only with a bin, empty ideas dropped", () => {
    const s = { sel: ["uc"], gold: "uc", bin: "", why: "leftover", ideas: ["  רעיון ", "", "  "] };
    assert.deepEqual(plain(D.formatsPayload(s, 5)), { f: ["uc"], g: "uc", b: "", w: "", x: ["רעיון"] });
    const t = { ...s, bin: "dr", why: "x".repeat(300), ideas: Array(9).fill("i") };
    const p = D.formatsPayload(t, 5);
    assert.equal(p.w.length, 200);
    assert.equal(p.x.length, 5);
  });
  test("ranking, the day and the top lists", () => {
    const rows = D.ranked({ ex: 3, uc: 5 }, F);
    assert.deepEqual(plain(rows.slice(0, 2).map((r) => r.id)), ["uc", "ex"]);
    assert.equal(rows.length, F.length);
    const day = D.daySlots(rows, 6);
    assert.equal(day.length, 6);
    assert.equal(day[2], null);
    assert.deepEqual(plain(D.topList({ uc: 1, zz: 9, dr: 4 }, F, 3).map((x) => x.id)), ["dr", "uc"]);
    assert.equal(D.widths(rows)[0].pct, 100);
  });
  test("topic bars: sorted, scaled, the leaders marked", () => {
    const bars = D.topicBars({ b: 4, a: 2 }, ["a", "b", "c"], 2);
    assert.deepEqual(plain(bars.map((x) => [x.topic, x.pct, x.lead])), [["b", 100, true], ["a", 50, true], ["c", 0, false]]);
  });
});
