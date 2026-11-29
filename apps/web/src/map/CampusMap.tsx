// The Leaflet map of one day (issues #93, #116): all six re:Invent venues,
// every day, each with its OpenStreetMap outline and its name, and the Las
// Vegas Monorail's track and stations. A venue with sessions on the chosen
// day is filled and carries their numbers in the day's order (the same
// numbers as the list under the map), with a count when several share it.
// Hallway draws no walks and no shuttle routes: AWS publishes neither in a
// form Hallway may use, and the owner asked for the buildings, not walks.
//
// Every venue's marker is a keyboard-focusable button (Leaflet marks it so,
// and Enter clicks it) named for the venue and what is there today. The page
// lists the same day as text under the map, so nothing here is the only way
// to read it.
import * as L from "leaflet";
import type { Venues } from "@hallway/contracts";
import { useEffect, useRef, useState } from "react";
import type { CalendarEntry } from "../schedule/WeekCalendar.tsx";
import { addBaseLayer, restyleBase, type BaseLayer } from "./basemap.ts";
import { campus } from "./campus.ts";
import type { DayAtVenues } from "./day-venues.ts";

interface CampusMapProps {
  venues: Venues;
  day: DayAtVenues<CalendarEntry>;
  selected: string | null;
  onSelect: (venueId: string) => void;
}

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function CampusMap({ venues, day, selected, onSelect }: CampusMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const base = useRef<BaseLayer | null>(null);
  const overlay = useRef<L.LayerGroup | null>(null);
  const select = useRef(onSelect);
  select.current = onSelect;
  // Bumped when the color scheme changes, so the overlay redraws in its tokens.
  const [scheme, setScheme] = useState(0);

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, {
      minZoom: 13,
      maxZoom: 18,
      maxBounds: L.latLngBounds(campus).pad(0.1),
      // Whole zooms only: a fractional zoom scales the canvas tiles and draws
      // a hairline seam between them.
      zoomSnap: 1,
      attributionControl: true,
    });
    m.attributionControl.setPrefix(false);
    // All six venues, once: the venues do not change with the day. The side
    // padding leaves room for the names beside the westmost marker (Caesars
    // Palace, named to its left) and the eastern ones (named to their right).
    // Below zoom 14 the four northern venues' markers cover each other, so a
    // phone narrower than the names need keeps zoom 14 and clips a name's end.
    m.fitBounds(L.latLngBounds(venues.venues.flatMap((v) => v.outline as L.LatLngTuple[])), {
      paddingTopLeft: [88, 24],
      paddingBottomRight: [102, 24],
    });
    if (m.getZoom() < 14) m.setZoom(14, { animate: false });
    base.current = addBaseLayer(m);
    overlay.current = L.layerGroup().addTo(m);
    map.current = m;
    // Station names from zoom 16, where they no longer cover the venues.
    const zoomed = () => box.current?.classList.toggle("named", m.getZoom() >= 16);
    m.on("zoomend", zoomed);
    zoomed();
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const repaint = () => {
      if (base.current) restyleBase(base.current);
      setScheme((n) => n + 1);
    };
    dark.addEventListener("change", repaint);
    return () => {
      dark.removeEventListener("change", repaint);
      m.remove();
      map.current = null;
    };
  }, [venues]);

  useEffect(() => {
    const layer = overlay.current;
    if (!layer) return;
    layer.clearLayers();
    const tint = token("--tint");
    const quiet = token("--label2");
    const rail = token("--map-monorail");
    const cell = token("--cell");

    for (const line of venues.monorail.track) {
      L.polyline(line as L.LatLngTuple[], { color: rail, weight: 4, opacity: 0.9, lineCap: "round", interactive: false }).addTo(layer);
    }
    for (const station of venues.monorail.stations) {
      L.circleMarker(station.center as L.LatLngTuple, { radius: 4.5, color: rail, weight: 2.5, fillColor: cell, fillOpacity: 1, interactive: false }).addTo(layer);
      L.marker(station.center as L.LatLngTuple, {
        icon: L.divIcon({ className: "station-name", html: escape(station.name), iconSize: undefined }),
        interactive: false,
        keyboard: false,
      }).addTo(layer);
    }

    const busy = new Map(day.venues.map((at) => [at.venueId, at]));
    for (const v of venues.venues) {
      // The tapped venue takes the tint even when nothing of the day is there.
      const on = busy.has(v.venueId) || v.venueId === selected;
      L.polygon(v.outline as L.LatLngTuple[], {
        color: on ? tint : quiet,
        weight: on ? 2 : 1.5,
        opacity: on ? 1 : 0.8,
        fillColor: on ? tint : quiet,
        fillOpacity: v.venueId === selected ? 0.4 : on ? 0.22 : 0.08,
        interactive: false,
      }).addTo(layer);
    }

    // Names point away from the middle of the campus, so the west-side venue
    // (Caesars Palace) labels to the left and the Strip's east side to the
    // right, and no name lies across another venue.
    const middle = venues.venues.reduce((sum, v) => sum + v.center[1], 0) / venues.venues.length;
    for (const v of venues.venues) {
      const at = busy.get(v.venueId);
      const count = at?.entries.length ?? 0;
      const order = !at ? "" : at.numbers.length > 0 ? at.numbers.join(", ") : "All day";
      const spoken = !at
        ? `${v.name}: nothing on your schedule here this day`
        : `${v.name}: ${count === 1 ? "1 session" : `${count} sessions`} this day${at.numbers.length > 0 ? `, number ${at.numbers.join(" and ")} in the day's order` : ", all day"}`;
      const mark = at
        ? `<span class="pin-order">${escape(order)}${count > 1 ? `<span class="pin-count">${count}</span>` : ""}</span>`
        : `<span class="pin-dot"></span>`;
      const side = v.center[1] < middle - 0.003 ? "left" : "right";
      const classes = ["venue-pin", side, at ? "busy" : "idle", v.venueId === selected ? "selected" : ""].filter(Boolean).join(" ");
      const marker = L.marker(v.center as L.LatLngTuple, {
        icon: L.divIcon({ className: classes, html: `${mark}<span class="pin-name">${escape(shortName(v.name))}</span>`, iconSize: undefined }),
        title: spoken,
        riseOnHover: true,
        zIndexOffset: at ? 1000 : 500,
      }).addTo(layer);
      marker.on("click", () => select.current(v.venueId));
      const element = marker.getElement();
      element?.setAttribute("role", "button");
      element?.setAttribute("aria-label", spoken);
      // Leaflet makes the marker focusable but Enter does not click it, so a
      // button's keys are wired here.
      element?.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        select.current(v.venueId);
      });
    }
  }, [venues, day, selected, scheme]);

  return <div ref={box} className="campus-map" aria-label="Map of the re:Invent venues and the monorail" role="region" />;
}

/** "MGM Grand Conference Center" -> "MGM Grand": the map's label is short; the spoken name is whole. */
function shortName(name: string): string {
  return name.replace(/ (Conference|Convention) Center$/, "").replace(/ Expo$/, "");
}
