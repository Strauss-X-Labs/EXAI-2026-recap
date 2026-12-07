// Fitness functions: every principle in ARCHITECTURE.md §2 maps to a test here, for every page.
// A principle without a test is a recommendation. We don't keep recommendations.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { PAGES, PAGE_DIRS, hub, appsScriptSource } from "./_source.mjs";

const NAMESPACES = ["http://www.w3.org/2000/svg"];
const FONTS = ["https://fonts.googleapis.com", "https://fonts.gstatic.com"];
const APPS_SCRIPT = "https://script.google.com/macros/s/";
// Extra origins a page may link to, only on a click. Nothing is loaded from them.
const LINKS = { fishing: ["https://wa.me/"] };
const STORAGE = { fishing: ["DEVICE_KEY", "PREFS[name]"], "forum-2027": ["DEVICE_KEY"] };
const strip = (src) => src.replace(/(^|[^:])\/\/.*$/gm, "$1").replace(/\/\*[\s\S]*?\*\//g, "");
const noStyle = (s) => s.replace(/<style>[\s\S]*?<\/style>/g, "");
const ci = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");

describe("the hub lists every page, and only pages", () => {
  test("one card per page folder", () => {
    assert.deepEqual(hub.content.pages.map((p) => p.dir).sort(), PAGE_DIRS);
  });
  test("the hub never talks to the network or stores anything", () => {
    assert.doesNotMatch(strip(hub.uiSource), /\b(fetch|localStorage|XMLHttpRequest|sendBeacon)\b/);
  });
  test("the hub links only to page folders", () => {
    assert.match(hub.uiSource, /href="\$\{esc\(p\.dir\)\}\/index\.html"/);
  });
});

describe("P1 · one file per page", () => {
  test("deploy ships the hub and each page's index.html, and nothing else", () => {
    assert.match(ci, /cp index\.html _site\//);
    assert.match(ci, /for d in \*\/; do[\s\S]*?cp "\$d"index\.html "_site\/\$d"/);
    assert.doesNotMatch(ci, /cp -r/);
  });
  for (const [dir, p] of Object.entries(PAGES)) {
    test(`${dir}: no script loads a file`, () => assert.doesNotMatch(p.html, /<script[^>]*\bsrc=/i));
    test(`${dir}: no local src, href or url() references`, () => {
      const refs = [...p.html.matchAll(/\b(?:src|href)="([^"$]*)"|url\(\s*["']?([^"')]+)/g)].map((m) => m[1] ?? m[2]);
      const local = refs.filter((r) => !/^(https:|data:|#)/.test(r));
      assert.deepEqual(local, []);
    });
    test(`${dir}: no dynamic imports or modules`, () => assert.doesNotMatch(strip(p.codeOnly), /\bimport\s*\(|type="module"/));
  }
});

describe("P2 · answers leave only on a click, and nothing identifying ever leaves", () => {
  for (const [dir, p] of Object.entries(PAGES)) {
    const code = strip(noStyle(p.codeOnly));
    const outsideNet = strip(noStyle(p.codeOnly.replace(p.netSource, "")));
    const net = strip(p.netSource);
    const ui = strip(p.uiSource);
    const re = (api) => new RegExp(`\\b${api.replace(/[.(]/g, (c) => "\\" + c)}`);

    for (const api of ["XMLHttpRequest", "sendBeacon", "WebSocket", "EventSource", "sessionStorage", "indexedDB",
      "document.cookie", "Worker", "BroadcastChannel", "caches", "window.open("]) {
      test(`${dir}: no ${api}`, () => assert.doesNotMatch(code, re(api)));
    }
    for (const api of ["fetch", "localStorage", "crypto"]) {
      test(`${dir}: ${api} only inside #ex-net`, () => assert.doesNotMatch(outsideNet, re(api)));
    }
    test(`${dir}: #ex-net fetches only the configured endpoint`, () => {
      const calls = [...net.matchAll(/\bfetch\(([^,)]*)/g)].map((m) => m[1].trim());
      assert.ok(calls.length > 0);
      for (const c of calls) assert.match(c, /^endpoint\b/, `fetch(${c})`);
    });
    test(`${dir}: storage keys are allow-listed`, () => {
      const used = [...net.matchAll(/localStorage\.(\w+)\(([^,)]*)/g)];
      for (const [, method, arg] of used) {
        assert.ok(["getItem", "setItem"].includes(method), `localStorage.${method}`);
        assert.ok(STORAGE[dir].includes(arg.trim()), `key ${arg}`);
      }
      assert.match(net, /const DEVICE_KEY = "exai\.device";/);
    });
    test(`${dir}: the endpoint is empty or an Apps Script Web App`, () => {
      assert.ok(p.config.endpoint === "" || /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(p.config.endpoint));
    });
    test(`${dir}: sending happens from exactly one button`, () => {
      assert.equal((ui.match(/Net\.submit\(/g) ?? []).length, dir === "fishing" ? 1 : 2);
    });
    test(`${dir}: no forms that could submit anywhere`, () => assert.doesNotMatch(p.html, /<form\b/i));
  }

  test("fishing sends exactly page, version, device id, score and catches", () => {
    assert.match(PAGES.fishing.netSource, /JSON\.stringify\(\{ p: "fishing", v: version, d: deviceId\(\), s: score, a: bits \}\)/);
    assert.match(PAGES.fishing.uiSource, /\$\("cmpBtn"\)\.addEventListener\("click", runCompare\)/);
  });
  test("fishing keeps the 'why not' text on the device", () => {
    assert.doesNotMatch(strip(PAGES.fishing.netSource).match(/const submit[\s\S]*?\n {2}\};/)[0], /why|PREFS/);
  });
  test("forum sends only from the send button, and reads without the device id", () => {
    const f = PAGES["forum-2027"];
    assert.match(f.uiSource, /\$\("send"\)\.addEventListener\("click", send\)/);
    assert.match(f.netSource, /fetch\(endpoint \+ "\?p=forum&q=" \+ q \+ "&v=" \+ encodeURIComponent\(version\)\)/);
  });
  test("all pages point at the same Apps Script", () => {
    assert.equal(new Set(Object.values(PAGES).map((p) => p.config.endpoint)).size, 1);
  });
  test("the Apps Script never echoes other devices", () => {
    assert.doesNotMatch(appsScriptSource, /reply\([^;]*\brows\b/);
    assert.match(appsScriptSource, /Texts are returned without who wrote them/);
  });
  test("the privacy promise is on every page", () => {
    assert.match(PAGES.fishing.html, /שום תשובה לא נשלחת לאף אחד/);
    assert.match(PAGES.fishing.html, /בעילום שם/);
    assert.match(PAGES["forum-2027"].html, /התשובות לא נשמרות עם שם/);
  });
});

describe("P3 · spec over body", () => {
  for (const [dir, p] of Object.entries(PAGES)) {
    test(`${dir}: the UI reads content only from #content`, () => {
      assert.match(p.uiSource, /getElementById\("content"\)/);
      assert.equal((p.html.match(/type="application\/json"/g) ?? []).length, 2, "#content and #config only");
    });
    test(`${dir}: no content string is hard-coded outside the spec`, () => {
      const strings = [];
      const walk = (v) => {
        if (typeof v === "string" && v.length >= 10) strings.push(v);
        else if (v && typeof v === "object") Object.values(v).forEach(walk);
      };
      walk(dir === "fishing" ? [p.content.stations, p.content.takeaways, p.content.ranks] : p.content.formats);
      assert.deepEqual(strings.filter((s) => p.codeOnly.includes(s)), []);
    });
  }
});

describe("P4 · ports and adapters", () => {
  for (const [dir, p] of Object.entries(PAGES)) {
    const domain = strip(p.domainSource);
    for (const token of ["document", "window", "navigator", "location", "Date", "Math.random",
      "setTimeout", "setInterval", "requestAnimationFrame", "matchMedia", "performance", "console", "fetch"]) {
      test(`${dir}: domain does not use ${token}`, () => assert.doesNotMatch(domain, new RegExp(`\\b${token.replace(".", "\\.")}\\b`)));
    }
    test(`${dir}: domain publishes exactly one global`, () => {
      assert.equal((domain.match(/\bglobalThis\b/g) ?? []).length, 1);
      assert.match(domain, /globalThis\.EXDomain\s*=/);
    });
    test(`${dir}: UI does not total or tally`, () => {
      assert.doesNotMatch(strip(p.uiSource), /\.reduce\(/);
    });
    test(`${dir}: order is content, config, domain, net, UI`, () => {
      const at = (id) => p.html.indexOf(`id="${id}"`);
      const order = ["content", "config", "ex-domain", "ex-net", "ex-ui"].map(at);
      assert.ok(order.every((x) => x > 0));
      assert.deepEqual([...order].sort((a, b) => a - b), order);
    });
    test(`${dir}: net does not draw or compute`, () => {
      assert.doesNotMatch(strip(p.netSource), /createElement|innerHTML|textContent\s*=|\.append|EXDomain/);
    });
  }
});

describe("P5 · zero runtime dependencies", () => {
  for (const [dir, p] of Object.entries(PAGES).concat([["hub", hub]])) {
    test(`${dir}: only allow-listed external origins`, () => {
      const allowed = FONTS.concat(APPS_SCRIPT, LINKS[dir] ?? []);
      const urls = [...p.html.matchAll(/https?:\/\/[^\s"'<>)`]+/g)].map((m) => m[0]);
      assert.deepEqual(urls.filter((u) => !NAMESPACES.some((n) => u.startsWith(n)) && !allowed.some((o) => u.startsWith(o))), []);
    });
    test(`${dir}: fonts fall back to system fonts`, () => assert.match(p.html, /--font-body:[^;]*Arial/));
  }
  test("package.json declares no runtime dependencies", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    assert.equal(Object.keys(pkg.dependencies ?? {}).length, 0);
  });
});

describe("P6 · accessible RTL (static part, the rest is in e2e)", () => {
  for (const [dir, p] of Object.entries(PAGES).concat([["hub", hub]])) {
    test(`${dir}: Hebrew, right to left, well-formed head`, () => {
      assert.match(p.html, /<html[^>]*\blang="he"[^>]*\bdir="rtl"/);
      const head = p.html.match(/<head>([\s\S]*?)<\/head>/)[1];
      assert.match(head, /<meta charset="utf-8">/);
      assert.match(head, /<title>[^<]+<\/title>/);
    });
    test(`${dir}: reduced motion is respected`, () => assert.match(p.html, /prefers-reduced-motion: reduce/));
  }
});

describe("P7 · small", () => {
  for (const [dir, p] of Object.entries(PAGES).concat([["hub", hub]])) {
    test(`${dir}: at most 60KB`, () => {
      const kb = statSync(p.path).size / 1024;
      assert.ok(kb <= 60, `${kb.toFixed(1)}KB`);
    });
  }
});
