// Which Protomaps build `npm run tiles` reads (issue #127). Protomaps keeps
// only recent daily builds, so a pinned one expires: when the pin answers
// anything but 200, walk back from today, one daily build at a time, and use
// the newest that answers. An explicit source (a URL or a local path) always
// wins and is never checked here.

/** The pinned default. Update it now and then; the fallback covers it when it expires. */
export const PINNED_BUILD = "20261128";
/** How many days before today the fallback looks back. */
export const LOOKBACK_DAYS = 14;

export const buildUrl = (build) => `https://build.protomaps.com/${build}.pmtiles`;

/** A UTC date as Protomaps names a daily build: YYYYMMDD. */
export const buildName = (date) => date.toISOString().slice(0, 10).replaceAll("-", "");

async function available(fetchFn, url) {
  try {
    const response = await fetchFn(url, { method: "HEAD" });
    return response.ok ? { ok: true } : { ok: false, why: String(response.status) };
  } catch (error) {
    return { ok: false, why: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * The source to cut from.
 * Resolves to { source, build, pinned, fallback }: `build` is the daily
 * build's name (null for an explicit source), `fallback` whether the pin was
 * passed over. Throws when neither the pin nor any recent build answers.
 */
export async function resolveTilesSource({
  arg,
  fetch: fetchFn = globalThis.fetch,
  now = new Date(),
  pinned = PINNED_BUILD,
  lookbackDays = LOOKBACK_DAYS,
  log = () => {},
} = {}) {
  if (arg) return { source: arg, build: null, pinned, fallback: false };

  const tried = [];
  const pin = await available(fetchFn, buildUrl(pinned));
  if (pin.ok) return { source: buildUrl(pinned), build: pinned, pinned, fallback: false };
  tried.push(`${pinned} (${pin.why})`);
  log(`Pinned Protomaps build ${pinned} is unavailable (${pin.why}); looking for the newest daily build.`);

  for (let back = 0; back <= lookbackDays; back++) {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - back));
    const build = buildName(day);
    if (build === pinned) continue;
    const got = await available(fetchFn, buildUrl(build));
    if (got.ok) return { source: buildUrl(build), build, pinned, fallback: true };
    tried.push(`${build} (${got.why})`);
  }
  throw new Error(
    `No Protomaps build found: the pin ${pinned} and every daily build from today back ${lookbackDays} days failed. ` +
      `Tried ${tried.join(", ")}. Pass a source: npm run tiles -- <url or .pmtiles path>.`,
  );
}
