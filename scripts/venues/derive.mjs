// `node scripts/venues/derive.mjs`: writes packages/domain/src/venue-data.ts
// from the newest answers measure.mjs committed under docs/discovery/venues/
// (issues #93, #116). Measure, commit, then derive: nothing in venue-data.ts
// is typed by hand, and derive.test.mjs fails when it differs from what this
// writes.
//
// Kept from the answers, to six decimals (about 0.1 m):
// - each venue in venue-list.ts: its outline and center (the middle of the
//   bounding box Overpass gave). Other buildings in the answer are left out.
// - the Las Vegas Monorail: its running track (the `railway=monorail` ways
//   named "Las Vegas Monorail" with no `service` tag, so not the yard), and
//   each station (`railway=station` + `station=monorail`) with its OSM name
//   and the middle of its bounding box, south to north.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { venueList } from "../../packages/domain/src/venue-list.ts";

const discovery = new URL("../../docs/discovery/venues/", import.meta.url);
const target = new URL("../../packages/domain/src/venue-data.ts", import.meta.url);

const newest = (prefix) => {
  const name = readdirSync(discovery)
    .filter((file) => file.startsWith(prefix) && file.endsWith(".json"))
    .sort()
    .at(-1);
  if (!name) throw new Error(`no ${prefix}*.json in docs/discovery/venues/`);
  return { name, data: JSON.parse(readFileSync(new URL(name, discovery), "utf8")) };
};

const at6 = (n) => Math.round(n * 1e6) / 1e6;
const middle = ({ minlat, minlon, maxlat, maxlon }) => [at6((minlat + maxlat) / 2), at6((minlon + maxlon) / 2)];

/** The text of venue-data.ts. */
export function deriveVenueData() {
  const osm = newest("osm-");
  const rail = newest("monorail-");
  const venues = venueList.map((venue) => {
    const element = osm.data.answer.elements.find((e) => e.type === venue.osm.type && e.id === venue.osm.id);
    if (!element) throw new Error(`${venue.venueId}: ${venue.osm.type}/${venue.osm.id} not in ${osm.name}`);
    return {
      venueId: venue.venueId,
      center: middle(element.bounds),
      outline: element.geometry.map(({ lat, lon }) => [at6(lat), at6(lon)]),
    };
  });
  const elements = rail.data.answer.elements;
  const track = elements
    .filter((e) => e.type === "way" && e.tags.railway === "monorail" && e.tags.name === "Las Vegas Monorail" && !e.tags.service)
    .sort((a, b) => a.id - b.id)
    .map((way) => way.geometry.map(({ lat, lon }) => [at6(lat), at6(lon)]));
  const stations = elements
    .filter((e) => e.tags.railway === "station" && e.tags.station === "monorail")
    .map((e) => ({ name: e.tags.name, osm: { type: e.type, id: e.id }, center: middle(e.bounds) }))
    .sort((a, b) => a.center[0] - b.center[0]);
  if (track.length === 0 || stations.length === 0) throw new Error(`no monorail track or stations in ${rail.name}`);
  const data = {
    measuredOn: { venues: osm.data.measuredOn, monorail: rail.data.measuredOn },
    venues,
    monorail: { track, stations },
  };
  return `// Written by scripts/venues/derive.mjs from docs/discovery/venues/${osm.name}
// and ${rail.name}. Do not edit: change the measurements and derive again.
// © OpenStreetMap contributors (ODbL).
export const venueData = ${JSON.stringify(data)} as const;
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(target, deriveVenueData());
  console.log(`wrote ${fileURLToPath(target)}`);
}
