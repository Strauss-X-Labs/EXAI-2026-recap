// Reads the shipped pages and extracts their modules by id. Tests run against the shipped files, not copies.
import { readFileSync, readdirSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));

// Every top-level folder with an index.html is a page. The hub must list each of them.
export const PAGE_DIRS = readdirSync(ROOT, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith(".") && existsSync(join(ROOT, d.name, "index.html")))
  .map((d) => d.name)
  .sort();

function blockOf(html, id, file) {
  const m = html.match(new RegExp(`<script[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)</script>`));
  if (!m) throw new Error(`Block #${id} not found in ${file}`);
  return m[1];
}

export function loadPage(dir) {
  const path = join(ROOT, dir, "index.html");
  const html = readFileSync(path, "utf8");
  const b = (id) => blockOf(html, id, `${dir}/index.html`);
  const contentSource = b("content"), configSource = b("config");
  const page = {
    dir, path, html, contentSource, configSource,
    domainSource: b("ex-domain"), netSource: b("ex-net"), uiSource: b("ex-ui"),
    content: JSON.parse(contentSource), config: JSON.parse(configSource),
  };
  page.codeOnly = html.replace(contentSource, "");
  // Run the domain in an empty sandbox: if it touches anything browser-only, it throws here.
  page.loadDomain = () => {
    const sandbox = { Math, JSON, RangeError, Object, Array, String, Number };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(page.domainSource, sandbox, { filename: `${dir}/index.html#ex-domain` });
    return sandbox.EXDomain;
  };
  // A copy with a different endpoint ("" = not connected). Returns a file:// URL.
  page.variantUrl = (endpoint) => {
    const out = html.replace(/"endpoint":\s*"[^"]*"/, `"endpoint": "${endpoint}"`);
    const tmp = mkdtempSync(join(tmpdir(), `exai-${dir}-`));
    writeFileSync(join(tmp, "index.html"), out);
    return pathToFileURL(join(tmp, "index.html")).href;
  };
  return page;
}

export const PAGES = Object.fromEntries(PAGE_DIRS.map((d) => [d, loadPage(d)]));

export const hub = (() => {
  const path = join(ROOT, "index.html");
  const html = readFileSync(path, "utf8");
  const contentSource = blockOf(html, "content", "index.html");
  return { path, html, contentSource, content: JSON.parse(contentSource), uiSource: blockOf(html, "ex-ui", "index.html") };
})();

export const appsScriptSource = readFileSync(join(ROOT, "apps-script", "Code.gs"), "utf8");

// Run Code.gs in a sandbox with fake Google services. Each tab is a fake sheet.
export function loadAppsScript({ tabs = {}, cache = {} } = {}) {
  const makeSheet = (rows) => ({
    rows: rows.map((r) => r.slice()),
    getLastRow() { return this.rows.length; },
    appendRow(r) { this.rows.push(r.slice()); },
    setFrozenRows() {},
    getRange(row, col, numRows, numCols) {
      const data = this.rows.slice(row - 1, row - 1 + numRows).map((r) => {
        const x = r.slice(col - 1, col - 1 + numCols);
        while (x.length < numCols) x.push("");
        return x;
      });
      return { getValues: () => data };
    },
  });
  const sheets = Object.fromEntries(Object.entries(tabs).map(([k, rows]) => [k, makeSheet(rows)]));
  const ss = {
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => (sheets[n] = makeSheet([])),
  };
  const sandbox = {
    Math, JSON, Object, Array, String, Number, RegExp, Date,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache[k] ?? null, put: (k, v) => { cache[k] = v; }, remove: (k) => { delete cache[k]; } }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) },
  };
  vm.runInNewContext(appsScriptSource + "\n;globalThis.__api = { doPost, doGet, setup, CONFIG, HEADERS, summarizeFishing, tallyForum, validateFishing, validateForum };", sandbox);
  const api = sandbox.__api;
  const post = (body) => JSON.parse(api.doPost({ postData: { contents: typeof body === "string" ? body : JSON.stringify(body) } }).text);
  const get = (params) => JSON.parse(api.doGet({ parameter: params }).text);
  // Topics are typed by hand into the forum_topics tab.
  const setTopics = (list) => { api.setup(); sheets.forum_topics.rows = [["topic"]].concat(list.map((t) => [t])); };
  return { ...api, post, get, sheets, cache, setTopics };
}
