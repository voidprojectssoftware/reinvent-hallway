import { describe, expect, it } from "vitest";
import type { Session } from "@hallway/contracts";
import { dayAtVenues } from "./day-venues.ts";

const venues = {
  venues: ["venetian", "caesars-forum", "caesars-palace", "wynn"].map((venueId) => ({
    venueId,
    name: venueId,
    osm: { type: "way" as const, id: 1 },
    center: [36.1, -115.17] as [number, number],
    outline: [],
  })),
};

// Tuesday 1 December 2026 in Las Vegas (UTC-8).
const at = (hhmm: string) => `2026-12-01T${String(Number(hhmm.slice(0, 2)) + 8).padStart(2, "0")}:${hhmm.slice(3)}:00.000Z`;
const entry = (id: string, venueId: string | undefined, start: string, end: string, extra: Partial<Session> = {}) => ({
  sessionId: id,
  session: { sessionId: id, eventId: "e", code: id, startsAt: at(start), endsAt: at(end), lastSeenAt: at(start), ...(venueId ? { venueId } : {}), ...extra },
});

describe("dayAtVenues", () => {
  it("numbers the day's timed sessions in time order", () => {
    const day = dayAtVenues(
      [entry("C", "wynn", "16:00", "18:00"), entry("A", "venetian", "09:00", "10:00"), entry("B", "caesars-palace", "10:20", "11:00")],
      "2026-12-01",
      venues,
    );
    expect(day.stops.map((s) => [s.entry.sessionId, s.number])).toEqual([["A", 1], ["B", 2], ["C", 3]]);
    expect(day.venues.map((v) => [v.venueId, v.numbers])).toEqual([["venetian", [1]], ["caesars-palace", [2]], ["wynn", [3]]]);
  });

  it("puts sessions at one venue together, and a session it cannot place under unplaced", () => {
    const day = dayAtVenues(
      [
        entry("A", "venetian", "09:00", "10:00"),
        entry("X", undefined, "10:30", "11:00", { venue: "Las Vegas Festival Grounds" }),
        entry("B", "venetian", "13:00", "14:00"),
        entry("E", "venetian", "00:00", "23:59", { isAllDay: true }),
      ],
      "2026-12-01",
      venues,
    );
    expect(day.venues).toEqual([{ venueId: "venetian", entries: [day.stops[0]!.entry, day.stops[2]!.entry, day.allDay[0]], numbers: [1, 3] }]);
    expect(day.unplaced.map((e) => e.sessionId)).toEqual(["X"]);
    expect(day.allDay.map((e) => e.sessionId)).toEqual(["E"]);
  });

  it("does not place a venue id the Venues resource no longer has (a 2025 venue)", () => {
    const day = dayAtVenues([entry("M", "mandalay-bay", "09:00", "10:00", { venue: "Mandalay Bay" })], "2026-12-01", venues);
    expect(day.venues).toEqual([]);
    expect(day.unplaced.map((e) => e.sessionId)).toEqual(["M"]);
  });

  it("leaves out other days", () => {
    const day = dayAtVenues([entry("A", "venetian", "09:00", "10:00")], "2026-12-02", venues);
    expect(day.stops).toEqual([]);
    expect(day.venues).toEqual([]);
  });
});
