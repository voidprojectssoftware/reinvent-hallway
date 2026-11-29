// One day of a week across the campus (issues #93, #116): the day's timed
// sessions in time order and numbered, and which of them each venue holds.
// Worked out here from the entries the screen holds and the Venues resource,
// as clash.ts works out overlaps. The map marks every venue; this says which
// of them have something today.
import type { Session, Venues } from "@hallway/contracts";
import { eventDate } from "../time.ts";

export interface DayEntry {
  sessionId: string;
  session: Session;
}

export interface Stop<E extends DayEntry> {
  entry: E;
  /** 1 for the day's first timed session, and so on. */
  number: number;
}

export interface AtVenue<E extends DayEntry> {
  venueId: string;
  /** The day's sessions there: timed ones in order, then all-day ones. */
  entries: E[];
  /** The day's numbers of the timed ones. */
  numbers: number[];
}

export interface DayAtVenues<E extends DayEntry> {
  stops: Stop<E>[];
  allDay: E[];
  /** Only the venues with something this day, in the order of their first session. */
  venues: AtVenue<E>[];
  /** Sessions on this day whose venue Hallway cannot place. */
  unplaced: E[];
}

/** The day's sessions by venue. Untimed sessions are not on any day, so not here. */
export function dayAtVenues<E extends DayEntry>(entries: readonly E[], date: string, venues: Pick<Venues, "venues">): DayAtVenues<E> {
  const known = new Set(venues.venues.map((venue) => venue.venueId));
  const placed = (entry: E) => entry.session.venueId !== undefined && known.has(entry.session.venueId);
  const onDay = entries.filter((entry) => entry.session.startsAt && eventDate(entry.session.startsAt) === date);
  const allDay = onDay.filter((entry) => entry.session.isAllDay);
  const stops = onDay
    .filter((entry) => !entry.session.isAllDay)
    .sort((a, b) => Date.parse(a.session.startsAt!) - Date.parse(b.session.startsAt!))
    .map((entry, index) => ({ entry, number: index + 1 }));

  const at = new Map<string, AtVenue<E>>();
  const atVenue = (venueId: string) => {
    let venue = at.get(venueId);
    if (!venue) at.set(venueId, (venue = { venueId, entries: [], numbers: [] }));
    return venue;
  };
  for (const stop of stops) {
    if (!placed(stop.entry)) continue;
    const venue = atVenue(stop.entry.session.venueId!);
    venue.entries.push(stop.entry);
    venue.numbers.push(stop.number);
  }
  for (const entry of allDay) if (placed(entry)) atVenue(entry.session.venueId!).entries.push(entry);

  return { stops, allDay, venues: [...at.values()], unplaced: onDay.filter((entry) => !placed(entry)) };
}
