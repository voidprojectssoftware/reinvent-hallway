import { describe, expect, it } from "vitest";
import { monorail, venueOf, venues } from "./venues";

describe("venueOf", () => {
  it.each([
    ["Venetian", "venetian"],
    ["The Venetian", "venetian"],
    ["Venetian | Level 2", "venetian"],
    ["Venetian, Level 4, Lando 4201", "venetian"],
    ["VENETIAN EXPO", "venetian"],
    ["Caesars Forum", "caesars-forum"],
    ["Caesars Palace", "caesars-palace"],
    ["MGM Grand", "mgm-grand"],
    ["MGM Grand Conference Center", "mgm-grand"],
    ["Wynn", "wynn"],
    ["Wynn Las Vegas", "wynn"],
    ["Encore", "encore"],
    ["Encore at Wynn", "encore"],
  ])("maps %j to %s", (text, venueId) => {
    expect(venueOf(text)).toBe(venueId);
  });

  it.each([
    ["Las Vegas Festival Grounds"],
    // A 2025 venue, not a 2026 one (AWS's FAQ lists six; issue #116).
    ["Mandalay Bay"],
    ["Mandalay Bay Convention Center | South"],
    ["Caesars"],
    ["Wynnsboro"],
    ["Online"],
    [""],
  ])("maps %j to no venue", (text) => {
    expect(venueOf(text)).toBeUndefined();
  });

  it("has no venue for a session without venue text", () => {
    expect(venueOf(undefined)).toBeUndefined();
  });
});

describe("the measured venues", () => {
  it("has a center and a closed outline for every venue", () => {
    for (const venue of venues) {
      expect(venue.outline.length).toBeGreaterThan(3);
      expect(venue.outline[0]).toEqual(venue.outline.at(-1));
      const [lat, lon] = venue.center;
      expect(lat).toBeGreaterThan(36.08);
      expect(lat).toBeLessThan(36.14);
      expect(lon).toBeGreaterThan(-115.19);
      expect(lon).toBeLessThan(-115.15);
    }
  });

  it("is the six 2026 venues AWS's FAQ lists", () => {
    expect(venues.map((v) => v.venueId).sort()).toEqual(["caesars-forum", "caesars-palace", "encore", "mgm-grand", "venetian", "wynn"]);
  });
});

describe("the monorail", () => {
  it("runs from MGM Grand in the south to the Sahara in the north", () => {
    expect(monorail.stations).toHaveLength(7);
    expect(monorail.stations[0]!.name).toBe("MGM Grand");
    expect(monorail.stations.at(-1)!.name).toMatch(/^Sahara/);
    for (const line of monorail.track) expect(line.length).toBeGreaterThan(1);
  });
});
