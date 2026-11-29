// `npm run tiles` survives an expired pin (issue #127), against a stubbed fetch.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildUrl, resolveTilesSource } from "./tiles-source.mjs";

const now = new Date("2026-11-29T15:00:00Z");

/** A fetch that answers 200 for the named builds and 404 for anything else, and records what it was asked. */
function stub(present) {
  const asked = [];
  const fetch = async (url, init) => {
    asked.push(url);
    assert.equal(init?.method, "HEAD");
    const ok = present.some((b) => url === buildUrl(b));
    return { ok, status: ok ? 200 : 404 };
  };
  return { fetch, asked };
}

test("the pinned build is used when it answers", async () => {
  const { fetch, asked } = stub(["20261110", "20261129"]);
  const got = await resolveTilesSource({ fetch, now, pinned: "20261110" });
  assert.deepEqual(got, { source: buildUrl("20261110"), build: "20261110", pinned: "20261110", fallback: false });
  assert.deepEqual(asked, [buildUrl("20261110")]);
});

test("a pinned build that 404s falls back to the newest daily build", async () => {
  const { fetch, asked } = stub(["20261126", "20261127"]);
  const logged = [];
  const got = await resolveTilesSource({ fetch, now, pinned: "20261110", log: (line) => logged.push(line) });
  assert.deepEqual(got, { source: buildUrl("20261127"), build: "20261127", pinned: "20261110", fallback: true });
  assert.deepEqual(asked, ["20261110", "20261129", "20261128", "20261127"].map(buildUrl));
  assert.match(logged.join("\n"), /20261110 is unavailable \(404\)/);
});

test("nothing found is a clear error naming what was tried", async () => {
  const { fetch, asked } = stub([]);
  await assert.rejects(resolveTilesSource({ fetch, now, pinned: "20261110", lookbackDays: 14 }), (error) => {
    assert.match(error.message, /No Protomaps build found/);
    assert.match(error.message, /20261110 \(404\)/);
    assert.match(error.message, /20261115 \(404\)/);
    assert.match(error.message, /npm run tiles -- <url or \.pmtiles path>/);
    return true;
  });
  // The pin, then today and the 14 days before it.
  assert.equal(asked.length, 16);
  assert.equal(asked.at(-1), buildUrl("20261115"));
});

test("a network error counts as unavailable, not a crash", async () => {
  const fetch = async (url) => {
    if (url === buildUrl("20261110")) throw new Error("getaddrinfo ENOTFOUND");
    return { ok: url === buildUrl("20261129"), status: 200 };
  };
  const got = await resolveTilesSource({ fetch, now, pinned: "20261110" });
  assert.equal(got.build, "20261129");
});

test("an explicit source wins and is not checked", async () => {
  const { fetch, asked } = stub([]);
  const got = await resolveTilesSource({ arg: "/data/planet.pmtiles", fetch, now });
  assert.equal(got.source, "/data/planet.pmtiles");
  assert.equal(got.build, null);
  assert.deepEqual(asked, []);
});
