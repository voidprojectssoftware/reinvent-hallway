# re:Invent venues: buildings and the monorail

Measured 2026-11-13 for issue #93 (the campus map) and reworked the same day
for issue #116 (all six 2026 venues, the monorail, no walking times). Measure,
commit, then derive: every coordinate and outline below comes from an
OpenStreetMap query whose answer is committed beside this file, and the
code's copy (`packages/domain/src/venue-data.ts`) is written from those
answers by a script, never by hand. `scripts/venues/derive.test.mjs` fails
when the two differ.

| Step | Command | Writes |
| --- | --- | --- |
| Measure | `node scripts/venues/measure.mjs [buildings\|monorail]` | `docs/discovery/venues/osm-<date>.json`, `docs/discovery/venues/monorail-<date>.json` |
| Derive | `node scripts/venues/derive.mjs` | `packages/domain/src/venue-data.ts` (the newest answer of each kind) |
| Base map | `npm run tiles` | `apps/web/public/tiles/` (git-ignored, ADR 0029) |

Map data © OpenStreetMap contributors, under the
[Open Database License](https://www.openstreetmap.org/copyright). The credit
is in the map's attribution control and in the Venues resource.

## Which venues

The six AWS names for 2026, and no others. AWS's FAQ
(https://aws.amazon.com/events/reinvent/faqs/, read 2026-11-13 for #116):
"across multiple venues including Caesars Forum, Caesars Palace, Encore, MGM
Grand, The Venetian, and Wynn". **Mandalay Bay is not a 2026 venue**: it was
a 2025 one, and the map from #93 had it because the test fixtures did. It is
gone from `venue-list.ts`, so a session AWS still writes as "Mandalay Bay" is
listed under "Not on the map", as is anything else outside the six (re:Play
at the Las Vegas Festival Grounds, for one).

The fixtures the demo data and the tests use
(`apps/api/src/schedule-fixtures/aws-reinvent2026-schedule.json`,
`e2e/fixtures/aws-reinvent2026-schedule-b.json`) now use 2026 venues only.
Their venue values:

| AWS `venue` | Distinct sessions | Maps to |
| --- | --- | --- |
| `Venetian` | 8 (rooms such as "Venetian Ballroom", "Expo Hall, Level 2", "Level 4, Lando 4201", "Level 5, Palazzo B") | `venetian` |
| `MGM Grand` | 3 | `mgm-grand` |
| `Caesars Forum` | 3 | `caesars-forum` |
| `Caesars Palace` | 1 (DAT302, was Mandalay Bay) | `caesars-palace` |
| `Encore` | 1 (OPS303, was Mandalay Bay) | `encore` |
| `Wynn` | 1 | `wynn` |
| `Las Vegas Festival Grounds` | 1 (re:Play) | none: listed under "Not on the map" |

The fixture rooms at Caesars Palace and Encore ("Room 210", "Room 302") are
made up for the tests; nothing about real room names was copied from AWS.

**Rooms are not mapped.** OpenStreetMap's indoor data around the Venetian and
Caesars Forum is doors and a few generic areas, with no named rooms (#93's
research, 2026-11-13), and the official floor plans are AWS's app and
copyrighted venue PDFs. A session's `room` stays text.

## How a venue string becomes a venue

`venueOf` in `packages/domain/src/venues.ts`, tested in `venues.test.ts`: the
text before the first `|` or `,`, folded to lowercase words (accents and
punctuation dropped, a leading "the" dropped), matched as a whole-word prefix
against each venue's aliases, longest first.

| Venue id | Aliases |
| --- | --- |
| `venetian` | venetian, venetian expo, venetian convention center, sands expo |
| `caesars-forum` | caesars forum |
| `caesars-palace` | caesars palace |
| `wynn` | wynn, wynn las vegas |
| `encore` | encore, encore las vegas, encore at wynn |
| `mgm-grand` | mgm grand, mgm |

So "Venetian | Level 2", "The Venetian" and "VENETIAN EXPO" are `venetian`;
"MGM Grand Conference Center" is `mgm-grand`; "Caesars" alone, "Wynnsboro"
and "Mandalay Bay" are nothing. "Palazzo" is not an alias: the Palazzo is its
own tower, and the fixtures only use it as a room name inside the Venetian
("Level 5, Palazzo B").

## The buildings (OpenStreetMap, 2026-11-13)

Found first with a name search over the Strip (Overpass,
`nwr["name"~"Venetian|Palazzo|Caesars|Wynn|Encore|MGM Grand|Mandalay|Festival Grounds|Sands Expo",i](36.08,-115.19,36.15,-115.14); out tags center;`),
which returned about 70 named objects. For each venue the building that holds
the sessions was chosen: the conference centre where OSM has one
(`amenity=conference_centre` on a building), else the hotel's own building.
Then measured by id with the query committed in `venues/osm-2026-11-13.json`
(from https://overpass-api.de, OSM data as of 2026-11-13T22:03:06Z). That
answer was taken for #93 and still holds Mandalay Bay's convention center
(way/116660354); `derive.mjs` reads only the venues in `venue-list.ts`, so it
is in the record and not on the map. #116 did not query the buildings again.

```
[out:json][timeout:60];
(
  way(id:111367819);
  way(id:762169780);
  way(id:115672893);
  way(id:205501268);
  way(id:27910891);
  way(id:27897924);
  way(id:116660354);
);
out tags center geom;
```

The center is the middle of the bounding box Overpass returns for the way
(what its `out center` gives for a way). Overpass leaves `center` out beside
`geom`, so the script takes it from `bounds`. The map puts each venue's
marker and name there.

| Venue id | Name | OSM element | OSM tags | Center (lat, lon) | Outline points |
| --- | --- | --- | --- | --- | --- |
| `venetian` | Venetian Expo | [way/111367819](https://www.openstreetmap.org/way/111367819) | name="Venetian Expo", building=yes, amenity=conference_centre, tourism=yes | 36.121898, -115.16623 | 26 |
| `caesars-forum` | Caesars Forum | [way/762169780](https://www.openstreetmap.org/way/762169780) | name="Caesars Forum", building=yes, amenity=conference_centre | 36.118937, -115.166189 | 115 |
| `caesars-palace` | Caesars Palace | [way/115672893](https://www.openstreetmap.org/way/115672893) | name="Caesars Palace Hotel and Casino", building=hotel, amenity=casino, tourism=hotel | 36.116625, -115.176653 | 148 |
| `wynn` | Wynn | [way/205501268](https://www.openstreetmap.org/way/205501268) | name="Wynn Las Vegas", building=commercial, tourism=hotel | 36.126651, -115.165631 | 56 |
| `encore` | Encore | [way/27910891](https://www.openstreetmap.org/way/27910891) | name="Encore Las Vegas", building=commercial, tourism=hotel | 36.129456, -115.164726 | 31 |
| `mgm-grand` | MGM Grand Conference Center | [way/27897924](https://www.openstreetmap.org/way/27897924) | name="MGM Grand Conference Center", building=yes, amenity=conference_centre | 36.104554, -115.164814 | 64 |

## The Las Vegas Monorail (OpenStreetMap, 2026-11-13)

AWS's FAQ: "Badge holders can also take the Las Vegas Monorail for free".
The map draws the line and its stations, with the legend "Monorail: free with
your re:Invent badge". One query, committed with its answer in
`venues/monorail-2026-11-13.json` (from https://overpass-api.de, OSM data as
of 2026-11-13T22:40:39Z):

```
[out:json][timeout:60];
(
  relation["route"="monorail"](36.09,-115.18,36.15,-115.14);
  way["railway"="monorail"](36.09,-115.18,36.15,-115.14);
  nwr["railway"="station"]["station"="monorail"](36.09,-115.18,36.15,-115.14);
);
out tags geom;
```

It returned 40 elements: the two direction route relations
([relation/5936155](https://www.openstreetmap.org/relation/5936155) north,
[relation/5936157](https://www.openstreetmap.org/relation/5936157) south,
`colour=#133D8C`, operator Las Vegas Monorail Company), 30 track ways and 7
stations. `derive.mjs` keeps:

- **The track**: the 19 ways tagged `railway=monorail` and
  `name="Las Vegas Monorail"` with no `service` tag (way ids 34008722,
  43875943, 134683366, 395310512, 395310671, 713423990, 915600062 to
  915600065, 915600080, 1421907599 to 1421907602, 1428906153, 1428906154,
  1428906161, 1428906162; 443 points). Left out: the yard ways
  (`service=yard`) and the crossovers (`service=crossover`), which no rider
  uses.
- **The stations**, each `railway=station` + `station=monorail`, under its
  OSM name, at the middle of its bounding box, south to north:

| Station (OSM name) | OSM element | Center (lat, lon) |
| --- | --- | --- |
| MGM Grand | [way/1557762828](https://www.openstreetmap.org/way/1557762828) | 36.102638, -115.16778 |
| Horseshoe/Paris Las Vegas | [way/1243659189](https://www.openstreetmap.org/way/1243659189) | 36.112221, -115.167479 |
| Caesar's Palace/Flamingo | [way/395437079](https://www.openstreetmap.org/way/395437079) | 36.116031, -115.168571 |
| Harrah's & The LINQ | [way/395437078](https://www.openstreetmap.org/way/395437078) | 36.118805, -115.168519 |
| Convention Center | [relation/19589022](https://www.openstreetmap.org/relation/19589022) | 36.129377, -115.154336 |
| Westgate | [way/134689730](https://www.openstreetmap.org/way/134689730) | 36.137134, -115.152967 |
| Sahara Las Vegas Monorail Station | [way/134684475](https://www.openstreetmap.org/way/134684475) | 36.142351, -115.154608 |

The station names are OpenStreetMap's, as tagged ("Caesar's Palace/Flamingo"
with its apostrophe). The map shows them from zoom 16. The line's color on
the map is the route's own `colour` in light mode and a lighter blue in dark
mode (`--map-monorail`).

## What is not on the map, and why

- **Walking times.** #93 drew the path between a day's venues with walking
  times from the OSRM foot router. The owner, 2026-11-13: "The walking
  distance for the map isn't useful. lets cut that." #116 removed the walks,
  their measurements (`walks-2026-11-13.json`, 42 routes), the router step in
  `measure.mjs` and every label that showed them. The file is in git history
  (#115) if they are ever wanted back.
- **Shuttle routes.** The FAQ says "Shuttles travel between properties and
  run continuously during conference hours" and "Transportation details will
  be provided in the fall." The stops and maps are in AWS's app only, which
  Hallway does not copy from. The map says so in one line under it and links
  the FAQ.

## What changes when

- A new venue string in real synced data that should map: add an alias in
  `packages/domain/src/venue-list.ts` with a test case in `venues.test.ts`.
  A new venue (AWS adds a building) needs its OSM id in `venue-list.ts`,
  `node scripts/venues/measure.mjs buildings` and `derive.mjs`.
- OpenStreetMap changes: rerun `measure.mjs` (one step or both) and
  `derive.mjs`; the new dated files sit beside the old ones and `derive.mjs`
  takes the newest.
