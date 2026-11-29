#!/usr/bin/env node
// `npm run smoke -- <url>`: is Hallway at <url> serving what production
// should (ADR 0030, docs/process/deploy.md)?
//
// - GET /api/events/reinvent2026 answers 200 (the Worker, D1 and migrations).
// - GET /api/auth/options lists exactly github and linkedin, and no dev
//   sign-in (the secrets are set; Google and Microsoft are not).
// - POST /api/dev/sign-in answers 404 (DEV_SIGN_IN is off). A POST, because
//   the route is POST only: a GET would answer 404 whatever the setting.
// - GET /api/docs answers 200 (the API reference).
// - GET /@nobody answers 404 with the web app's page (the person page path).
// - GET /og/x.png is not a 5xx (the share card renderer loads).
// - GET /privacy answers 200 with the web app's page (LinkedIn's app form
//   links it).
//
// Exit 0 when every check passed, 1 when one failed. Against a local
// `npm run dev` the dev sign-in check fails, as it should there.
import process from "node:process";

const isApp = (html) => html.includes('<div id="root">');

/** Each check's outcome: `{ name, ok, detail }`. */
export async function smoke(base, { fetch = globalThis.fetch } = {}) {
  const origin = new URL(base).origin;
  const results = [];
  const check = async (name, request, judge) => {
    try {
      const response = await fetch(`${origin}${request.path}`, { redirect: "manual", ...request.init });
      const body = await response.text();
      const { ok, detail } = judge(response, body);
      results.push({ name, ok, detail: `${response.status}${detail ? ` ${detail}` : ""}` });
    } catch (error) {
      results.push({ name, ok: false, detail: error.message });
    }
  };

  await check("the event answers", { path: "/api/events/reinvent2026" }, (r) => ({ ok: r.status === 200 }));
  await check("sign-in offers exactly GitHub and LinkedIn", { path: "/api/auth/options" }, (r, body) => {
    let options = null;
    try {
      options = JSON.parse(body);
    } catch {
      return { ok: false, detail: "not JSON" };
    }
    const providers = [...(options.providers ?? [])].sort();
    const ok = r.status === 200 && providers.join(",") === "github,linkedin" && options.devSignIn === false;
    return { ok, detail: `providers ${JSON.stringify(options.providers)}, devSignIn ${options.devSignIn}` };
  });
  await check(
    "dev sign-in is off",
    {
      path: "/api/dev/sign-in",
      init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Smoke Test" }) },
    },
    (r) => ({ ok: r.status === 404, detail: r.status === 404 ? "" : "(expected 404: DEV_SIGN_IN must not be 1)" }),
  );
  await check("the API reference loads", { path: "/api/docs" }, (r) => ({ ok: r.status === 200 }));
  await check("an unknown person is the app with 404", { path: "/@nobody" }, (r, body) => ({
    ok: r.status === 404 && isApp(body),
    detail: isApp(body) ? "the app's page" : "not the app's page",
  }));
  await check("the share card renderer does not fail", { path: "/og/x.png" }, (r) => ({ ok: r.status < 500 }));
  await check("the privacy page loads", { path: "/privacy" }, (r, body) => ({ ok: r.status === 200 && isApp(body) }));
  return results;
}

async function main() {
  const base = process.argv[2];
  if (!base || !/^https?:\/\//.test(base)) {
    console.error("Usage: npm run smoke -- <url>, e.g. npm run smoke -- https://hallway.voidprojects.ai");
    process.exit(2);
  }
  const results = await smoke(base);
  for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.name}: ${r.detail}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? `\nAll ${results.length} checks passed.` : `\n${failed} of ${results.length} checks failed.`);
  process.exit(failed === 0 ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
