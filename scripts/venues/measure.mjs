// `node scripts/venues/measure.mjs [buildings|monorail]`: measures the campus
// map's data from OpenStreetMap and commits the raw answers (issues #93,
// #116). Run by hand when a venue is added or the data should be refreshed;
// then run `node scripts/venues/derive.mjs`. Nothing at build or run time
// reaches the network. With no argument it measures both.
//
// 1. buildings: each venue in packages/domain/src/venue-list.ts by its OSM
//    id, with its tags, outline and bounding box. Written to
//    docs/discovery/venues/osm-<date>.json with the query.
// 2. monorail: the Las Vegas Monorail's route, track and stations over the
//    Strip. Written to docs/discovery/venues/monorail-<date>.json with the
//    query.
//
// Both go to the public Overpass API, one query each, and back off when it
// is busy. Data © OpenStreetMap contributors, ODbL.
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { venueList } from "../../packages/domain/src/venue-list.ts";

const out = new URL("../../docs/discovery/venues/", import.meta.url);
const date = new Date().toISOString().slice(0, 10);
const userAgent = "venue-discovery-script";
// The main public server first; another public instance when it is busy.
const servers = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];

const queries = {
  buildings: {
    file: "osm",
    query: `[out:json][timeout:60];
(
${venueList.map((venue) => `  ${venue.osm.type}(id:${venue.osm.id});`).join("\n")}
);
out tags center geom;`,
  },
  // The route relation (its members carry their geometry under `out geom`),
  // the monorail track ways, and the stations, in a box around the Strip.
  monorail: {
    file: "monorail",
    query: `[out:json][timeout:60];
(
  relation["route"="monorail"](36.09,-115.18,36.15,-115.14);
  way["railway"="monorail"](36.09,-115.18,36.15,-115.14);
  nwr["railway"="station"]["station"="monorail"](36.09,-115.18,36.15,-115.14);
);
out tags geom;`,
  },
};

async function overpass(query) {
  for (const server of servers) {
    for (let wait = 5000; wait <= 40000; wait *= 2) {
      const response = await fetch(server, {
        method: "POST",
        headers: { "user-agent": userAgent, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ data: query }),
      });
      if (response.ok) return { server, answer: await response.json() };
      if (![429, 502, 503, 504].includes(response.status)) throw new Error(`${server}: ${response.status} ${await response.text()}`);
      console.log(`${server} busy (${response.status}), retrying in ${wait / 1000} s`);
      await sleep(wait);
    }
  }
  throw new Error("every Overpass server was busy");
}

const which = process.argv[2] ? [process.argv[2]] : Object.keys(queries);
mkdirSync(out, { recursive: true });
for (const name of which) {
  const step = queries[name];
  if (!step) throw new Error(`unknown step ${name}: buildings or monorail`);
  const { server, answer } = await overpass(step.query);
  writeFileSync(
    new URL(`${step.file}-${date}.json`, out),
    `${JSON.stringify({ measuredOn: date, source: server, license: "ODbL, © OpenStreetMap contributors", query: step.query, answer }, null, 2)}\n`,
  );
  console.log(`${step.file}-${date}.json: ${answer.elements.length} elements from ${server}`);
}
