/**
 * EX:AI 2026 recap · Apps Script (one backend for every page in the repo)
 *
 * Pasted into one Google Sheet: Extensions → Apps Script. Runs as the sheet owner,
 * so the sheet itself stays private. The pages only know this Web App's URL.
 *
 * Every page has its own tab. Rows are append-only. Tallies count each device once: its latest row,
 * for the same content version only. Raw rows never leave the sheet.
 *
 * POST (text/plain JSON):
 *   fishing  { p:"fishing", v, d, s, a }            → { ok, n, avg, beat, rate }   (nulls below minCompare)
 *   forum    { p:"forum", v, d, k:"topics", t }      → { ok }
 *            { p:"forum", v, d, k:"formats", f, g, b, w, x } → { ok }
 * GET:
 *   ?p=forum&q=topics&v=…   → { ok, topics }       topics come from the forum_topics tab, edited by hand
 *   ?p=forum&q=results&v=…  → { ok, n, nt, topics, topicCounts, formats, gold, bin, whys, ideas }
 *   (anything else)          → { ok, service }
 */
const CONFIG = {
  maxPerMinute: 300, // global write limit, all pages together
  fishing: {
    sheet: "fishing",
    stations: 9,       // must match the number of stations in fishing/index.html #content
    base: 10,          // must match meta.base
    bonusMax: 5,       // must match meta.bonusMax
    minCompare: 5,     // must match "minCompare" in fishing/index.html #config
  },
  forum: {
    votes: "forum_votes",
    topics: "forum_topics",
    maxTopics: 2,
    maxFormats: 5,
    maxIdeas: 5,
    topicList: 8,      // at most this many topics are read from the tab
    whyMax: 200,
    ideaMax: 120,
    keepTexts: 40,     // how many recent texts the results screen gets
    // must match the format ids in forum-2027/index.html #content
    formats: ["uc", "vd", "ex", "ig", "pn", "rt", "mt", "ch", "ho", "dm", "tr", "mm", "mf", "aq", "dr"],
  },
};

const HEADERS = {
  fishing: ["received_at", "device", "content_version", "score"].concat(
    Array.from({ length: CONFIG.fishing.stations }, (_, i) => "s" + (i + 1))),
  forum_votes: ["received_at", "device", "content_version", "kind", "data"],
  forum_topics: ["topic"],
};

// ---------- sheets ----------
function setup() {
  Object.keys(HEADERS).forEach(tab_);
  return true;
}

function tab_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS[name]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function rows_(sh, width) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, width).getValues();
}

// ---------- entry points ----------
function doPost(e) {
  let body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || "");
  } catch (err) {
    return reply({ ok: false, error: "bad_json" });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ ok: false, error: "shape" });
  if (body.p === "fishing") return withLock_(function () { return postFishing(body); });
  if (body.p === "forum") return withLock_(function () { return postForum(body); });
  return reply({ ok: false, error: "page" });
}

function doGet(e) {
  const q = (e && e.parameter) || {};
  if (q.p === "forum" && q.q === "topics") return reply({ ok: true, topics: readTopics() });
  if (q.p === "forum" && q.q === "results") {
    if (typeof q.v !== "string" || !isVersion(q.v)) return reply({ ok: false, error: "version" });
    return reply(forumResults(q.v));
  }
  // Opening the URL in a browser shows that the service is up, and nothing else.
  return reply({ ok: true, service: "exai-2026-recap" });
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const cache = CacheService.getScriptCache();
    const key = "rate:" + Math.floor(Date.now() / 60000);
    const count = Number(cache.get(key) || 0);
    if (count >= CONFIG.maxPerMinute) return reply({ ok: false, error: "busy" });
    cache.put(key, String(count + 1), 120);
    return reply(fn());
  } finally {
    lock.releaseLock();
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- shared validation ----------
function keysAre(body, list) {
  return Object.keys(body).sort().join(",") === list.slice().sort().join(",");
}
function isDevice(d) { return typeof d === "string" && /^[0-9a-f]{32}$/.test(d); }
function isVersion(v) { return typeof v === "string" && /^\d+\.\d+\.\d+$/.test(v); }

// ---------- fishing: "חכות, לא דגים" ----------
function validateFishing(body) {
  const c = CONFIG.fishing;
  if (!keysAre(body, ["p", "v", "d", "s", "a"])) return "shape";
  if (typeof body.a !== "string" || !new RegExp("^[01]{" + c.stations + "}$").test(body.a)) return "answers";
  if (!isDevice(body.d)) return "device";
  if (!isVersion(body.v)) return "version";
  const hits = body.a.split("").filter(function (x) { return x === "1"; }).length;
  if (typeof body.s !== "number" || Math.floor(body.s) !== body.s) return "score";
  if (body.s < hits * c.base || body.s > hits * (c.base + c.bonusMax)) return "score"; // score must fit the catches
  return null;
}

function postFishing(body) {
  const problem = validateFishing(body);
  if (problem) return { ok: false, error: problem };
  const sh = tab_(CONFIG.fishing.sheet);
  sh.appendRow([new Date(), body.d, body.v, body.s].concat(body.a.split("").map(Number)));
  return summarizeFishing(rows_(sh, HEADERS.fishing.length), body);
}

// Pure: rows in, reply out. Latest row per device wins. Other devices are only ever counted, never returned.
function summarizeFishing(rows, body) {
  const c = CONFIG.fishing;
  const latest = {};
  rows.forEach(function (r) {
    if (String(r[2]) !== body.v) return;
    latest[String(r[1])] = { s: Number(r[3]) || 0, a: r.slice(4, 4 + c.stations).map(function (x) { return Number(x) === 1 ? 1 : 0; }) };
  });
  const devices = Object.keys(latest);
  const n = devices.length;
  if (n < c.minCompare) return { ok: true, n: n, avg: null, beat: null, rate: null };
  const mine = latest[body.d] ? latest[body.d].s : body.s;
  let sum = 0, below = 0;
  const hits = new Array(c.stations).fill(0);
  devices.forEach(function (d) {
    sum += latest[d].s;
    if (d !== body.d && latest[d].s < mine) below++;
    latest[d].a.forEach(function (x, i) { hits[i] += x; });
  });
  const round = function (x, k) { return Math.round(x * k) / k; };
  return {
    ok: true,
    n: n,
    avg: round(sum / n, 10),
    beat: round(below / Math.max(1, n - 1), 1000),
    rate: hits.map(function (h) { return round(h / n, 1000); }),
  };
}

// ---------- forum: "בונים יחד את 2027" ----------
function readTopics() {
  const sh = tab_(CONFIG.forum.topics);
  const seen = {};
  return rows_(sh, 1).map(function (r) { return String(r[0] == null ? "" : r[0]).trim().slice(0, 80); })
    .filter(function (t) { if (!t || seen[t]) return false; seen[t] = true; return true; })
    .slice(0, CONFIG.forum.topicList);
}

function uniqueStrings(a) {
  return Array.isArray(a) && a.every(function (x) { return typeof x === "string"; }) &&
    a.filter(function (x, i) { return a.indexOf(x) === i; }).length === a.length;
}

function validateForum(body, topics) {
  const c = CONFIG.forum;
  if (!isDevice(body.d)) return "device";
  if (!isVersion(body.v)) return "version";
  if (body.k === "topics") {
    if (!keysAre(body, ["p", "v", "d", "k", "t"])) return "shape";
    if (!uniqueStrings(body.t) || body.t.length < 1 || body.t.length > c.maxTopics) return "topics";
    if (!body.t.every(function (t) { return topics.indexOf(t) >= 0; })) return "topics";
    return null;
  }
  if (body.k === "formats") {
    if (!keysAre(body, ["p", "v", "d", "k", "f", "g", "b", "w", "x"])) return "shape";
    const valid = function (id) { return c.formats.indexOf(id) >= 0; };
    if (!uniqueStrings(body.f) || body.f.length < 1 || body.f.length > c.maxFormats || !body.f.every(valid)) return "formats";
    if (typeof body.g !== "string" || (body.g !== "" && body.f.indexOf(body.g) < 0)) return "gold";
    if (typeof body.b !== "string" || (body.b !== "" && (!valid(body.b) || body.f.indexOf(body.b) >= 0))) return "bin";
    if (typeof body.w !== "string" || body.w.length > c.whyMax || (body.b === "" && body.w !== "")) return "why";
    if (!Array.isArray(body.x) || body.x.length > c.maxIdeas) return "ideas";
    if (!body.x.every(function (s) { return typeof s === "string" && s.trim() !== "" && s.length <= c.ideaMax; })) return "ideas";
    return null;
  }
  return "kind";
}

function postForum(body) {
  const topics = body.k === "topics" ? readTopics() : [];
  const problem = validateForum(body, topics);
  if (problem) return { ok: false, error: problem };
  const data = body.k === "topics"
    ? { t: body.t }
    : { f: body.f, g: body.g, b: body.b, w: body.w.trim(), x: body.x.map(function (s) { return s.trim(); }) };
  // Stored as one JSON cell: it starts with "{", so the sheet never reads it as a formula.
  tab_(CONFIG.forum.votes).appendRow([new Date(), body.d, body.v, body.k, JSON.stringify(data)]);
  CacheService.getScriptCache().remove("forum:" + body.v);
  return { ok: true };
}

function forumResults(v) {
  const cache = CacheService.getScriptCache();
  const hit = cache.get("forum:" + v);
  if (hit) return JSON.parse(hit);
  const out = tallyForum(rows_(tab_(CONFIG.forum.votes), HEADERS.forum_votes.length), v, readTopics());
  cache.put("forum:" + v, JSON.stringify(out), 3);
  return out;
}

// Pure: rows in, tallies out. Latest row per device and kind wins. Texts are returned without who wrote them.
function tallyForum(rows, v, topics) {
  const c = CONFIG.forum;
  const latest = { topics: {}, formats: {} };
  rows.forEach(function (r, i) {
    if (String(r[2]) !== v || !latest[r[3]]) return;
    let data;
    try { data = JSON.parse(String(r[4])); } catch (err) { return; }
    latest[r[3]][String(r[1])] = { i: i, data: data };
  });
  const inc = function (o, k) { o[k] = (o[k] || 0) + 1; };
  const out = { ok: true, n: 0, nt: 0, topics: topics, topicCounts: {}, formats: {}, gold: {}, bin: {}, whys: [], ideas: [] };

  Object.keys(latest.topics).forEach(function (d) {
    const t = (latest.topics[d].data.t || []).filter(function (x) { return topics.indexOf(x) >= 0; });
    if (!t.length) return;
    out.nt++;
    t.forEach(function (x) { inc(out.topicCounts, x); });
  });

  const texts = [];
  Object.keys(latest.formats).forEach(function (d) {
    const row = latest.formats[d], x = row.data;
    out.n++;
    (x.f || []).forEach(function (id) { if (c.formats.indexOf(id) >= 0) inc(out.formats, id); });
    if (x.g) inc(out.gold, x.g);
    if (x.b) {
      inc(out.bin, x.b);
      if (x.w) texts.push({ i: row.i, why: [x.b, x.w] });
    }
    (x.x || []).forEach(function (s) { texts.push({ i: row.i, idea: s }); });
  });
  texts.sort(function (a, b) { return a.i - b.i; });
  out.whys = texts.filter(function (t) { return t.why; }).map(function (t) { return t.why; }).slice(-c.keepTexts);
  out.ideas = texts.filter(function (t) { return t.idea; }).map(function (t) { return t.idea; }).slice(-c.keepTexts);
  return out;
}
