// The content specs: schema and invariants. These are what an editor can break by hand.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PAGES, hub } from "./_source.mjs";

const semver = /^\d+\.\d+\.\d+$/;
const noBang = (label, s) => assert.doesNotMatch(s, /!/, `${label}: no exclamation marks in content`);

describe("fishing", () => {
  const c = PAGES.fishing.content;
  test("meta", () => {
    assert.match(c.meta.version, semver);
    for (const k of ["seconds", "base", "bonusMax"]) assert.ok(Number.isInteger(c.meta[k]) && c.meta[k] > 0, k);
  });
  test("every station has a tag, a question, 2 to 5 answers (the first is right) and feedback", () => {
    assert.ok(c.stations.length >= 5);
    c.stations.forEach((s, i) => {
      for (const k of ["tag", "q", "fb"]) assert.ok(typeof s[k] === "string" && s[k].trim(), `station ${i + 1}.${k}`);
      assert.ok(Array.isArray(s.a) && s.a.length >= 2 && s.a.length <= 5, `station ${i + 1} answers`);
      assert.equal(new Set(s.a).size, s.a.length, `station ${i + 1}: duplicate answers`);
      s.a.forEach((a) => assert.ok(a.length <= 60, `station ${i + 1}: "${a}" is too long for a fish`));
    });
  });
  test("ranks go down to 0, highest first", () => {
    const mins = c.ranks.map((r) => r.min);
    assert.equal(mins.at(-1), 0);
    assert.deepEqual([...mins].sort((a, b) => b - a), mins);
    c.ranks.forEach((r) => { assert.ok(r.title && r.text); noBang("rank", r.text); });
  });
  test("pilots: unique ids, each with art", () => {
    const ids = c.pilots.map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.match(PAGES.fishing.uiSource, new RegExp(`\\b${id}: '<`), `art for ${id}`);
  });
  test("share message has its placeholders", () => {
    assert.match(c.share.message, /\{pilot\}/);
    assert.match(c.share.message, /\{score\}/);
    assert.match(c.share.file, /^[\w.-]+\.png$/);
  });
});

describe("forum-2027", () => {
  const c = PAGES["forum-2027"].content;
  test("meta", () => {
    assert.match(c.meta.version, semver);
    assert.ok(c.meta.maxTopics >= 1 && c.meta.maxFormats >= 1 && c.meta.slots >= 1);
  });
  test("formats: unique ids, known categories, and enough to choose from", () => {
    const ids = c.formats.map((f) => f.id);
    assert.equal(new Set(ids).size, ids.length);
    const cats = c.categories.map((x) => x.id);
    c.formats.forEach((f) => assert.ok(cats.includes(f.cat), `${f.id}: category ${f.cat}`));
    assert.ok(c.formats.length > c.meta.maxFormats);
    for (const cat of cats) assert.ok(c.formats.some((f) => f.cat === cat), `empty category ${cat}`);
  });
  test("fallback topics are strings", () => {
    assert.ok(Array.isArray(c.topics) && c.topics.every((t) => typeof t === "string"));
  });
});

describe("hub", () => {
  test("every card has a title and a line", () => {
    hub.content.pages.forEach((p) => { assert.ok(p.title && p.text); noBang(p.dir, p.text); });
  });
});
