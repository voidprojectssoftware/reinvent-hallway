// The Venues resource (issues #93, #116): the buildings an event's sessions
// are held in, and the Las Vegas Monorail between them, for the campus map.
// Public facts, measured from OpenStreetMap (docs/discovery/venues.md).
import { z } from "zod";
import { EventId } from "./event.ts";

const LatLng = z
  .tuple([z.number(), z.number()])
  .meta({ description: "[latitude, longitude], WGS 84.", example: [36.121929, -115.16623] });

export const VenueId = z.string().meta({
  description: "Hallway's id for a venue, e.g. `venetian`. A session's `venueId` names one; a session without one is not on the map.",
  example: "venetian",
});

export const Venue = z
  .object({
    venueId: VenueId,
    name: z.string().meta({ example: "Venetian Expo" }),
    osm: z
      .object({ type: z.enum(["way", "node", "relation"]), id: z.int() })
      .meta({ description: "The OpenStreetMap element its outline comes from." }),
    center: LatLng.meta({ description: "The middle of the outline's bounding box." }),
    outline: z.array(LatLng).meta({ description: "The building's outline, closed (the first point is repeated last)." }),
  })
  .meta({ id: "Venue", description: "A building re:Invent sessions are held in." });
export type Venue = z.infer<typeof Venue>;

export const Monorail = z
  .object({
    track: z.array(z.array(LatLng)).meta({ description: "The running track, one line per OpenStreetMap way." }),
    stations: z
      .array(
        z.object({
          name: z.string().meta({ description: "As OpenStreetMap names it.", example: "Harrah's & The LINQ" }),
          osm: z.object({ type: z.enum(["way", "node", "relation"]), id: z.int() }),
          center: LatLng,
        }),
      )
      .meta({ description: "South to north." }),
  })
  .meta({ id: "Monorail", description: "The Las Vegas Monorail, free with a re:Invent badge (AWS's FAQ)." });
export type Monorail = z.infer<typeof Monorail>;

export const Venues = z
  .object({
    eventId: EventId,
    venues: z.array(Venue),
    monorail: Monorail,
    measuredOn: z
      .object({ venues: z.iso.date(), monorail: z.iso.date() })
      .meta({ description: "When the venue outlines and the monorail were read from OpenStreetMap." }),
    attribution: z.string().meta({ description: "Credit to show wherever the data is shown." }),
  })
  .meta({ id: "Venues", description: "The venues of an event Hallway can map, and the monorail between them." });
export type Venues = z.infer<typeof Venues>;
