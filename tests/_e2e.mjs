// Shared e2e plumbing: block the network, collect errors, and optionally serve Code.gs as the backend.
import { expect } from "@playwright/test";
import { loadAppsScript } from "./_source.mjs";

export const ENDPOINT = "https://script.google.com/macros/s/TEST_DEPLOYMENT_ID/exec";
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

// Every request that is not the file itself, a font, or (when given) the mocked endpoint fails the test.
export async function guard(page, info, { backend = null, down = false } = {}) {
  info.outsideRequests = [];
  info.calls = [];
  info.pageErrors = [];
  page.on("pageerror", (e) => info.pageErrors.push(e.message));
  await page.route("**/*", async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.protocol === "file:" || u.protocol === "data:" || u.protocol === "blob:") return route.continue();
    if (FONT_HOSTS.includes(u.hostname)) return route.abort(); // the system-font fallback must still work
    if (backend && u.origin + u.pathname === ENDPOINT) {
      info.calls.push({ method: req.method(), url: u.href, body: req.postData(), type: req.headers()["content-type"] });
      if (down) return route.abort("internetdisconnected");
      const out = req.method() === "POST" ? backend.post(req.postData()) : backend.get(Object.fromEntries(u.searchParams));
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(out) });
    }
    info.outsideRequests.push(u.href);
    return route.abort();
  });
}

export function check(info) {
  expect(info.outsideRequests, "requests outside the allow-list").toEqual([]);
  expect(info.pageErrors, "uncaught errors").toEqual([]);
}

export { loadAppsScript };
