// A week as a campus map, one day at a time (issues #93, #116). Loaded only
// when the Map view opens (schedule/WeekMap.tsx), so Leaflet and the tile
// renderer stay out of every other screen's bundle.
//
// The map shows all six re:Invent venues every day and the Las Vegas
// Monorail, and marks the venues with the chosen day's sessions. It is never
// the only way to read the day: under it is the same day as text, in order.
// Tapping a venue lists its sessions that day, each a link to the Session
// screen, or says there is nothing there.
import "leaflet/dist/leaflet.css";
import type { Venues } from "@hallway/contracts";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../api/client.ts";
import { EVENT_ID } from "../event.ts";
import { DayChips, pickDate } from "../schedule/DayChips.tsx";
import { sessionName, sessionPath } from "../schedule/EntryCell.tsx";
import type { CalendarEntry } from "../schedule/WeekCalendar.tsx";
import { eventDate, formatDate, formatTime } from "../time.ts";
import { CampusMap } from "./CampusMap.tsx";
import { dayAtVenues } from "./day-venues.ts";

export interface MapViewProps<E extends CalendarEntry> {
  entries: readonly E[];
  /** The week's days, first to last. */
  dates: readonly string[];
  /** The List | Calendar | Map switch, drawn at the right of the day's header. */
  toggle: ReactNode;
  /** A row for a session, as the list draws it. */
  cell: (entry: E) => ReactNode;
  /** The footnote under the day (My week's sync line). */
  foot?: ReactNode;
}

type Loaded = { state: "loading" } | { state: "failed" } | { state: "ready"; venues: Venues };

const faq = "https://aws.amazon.com/events/reinvent/faqs/";

export default function MapView<E extends CalendarEntry>({ entries, dates, toggle, cell, foot }: MapViewProps<E>) {
  const [search, setSearch] = useSearchParams();
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  useEffect(() => {
    let live = true;
    api.getVenues(EVENT_ID).then(
      (venues) => live && setLoaded({ state: "ready", venues }),
      () => live && setLoaded({ state: "failed" }),
    );
    return () => {
      live = false;
    };
  }, []);

  const busy = (date: string) => entries.some((entry) => entry.session.startsAt && eventDate(entry.session.startsAt) === date);
  const chosen = pickDate(search.get("day"), dates, busy);
  const venues = loaded.state === "ready" ? loaded.venues.venues : [];
  const day = dayAtVenues(entries, chosen, { venues });
  const dayCount = day.stops.length + day.allDay.length;
  const name = (venueId: string | undefined) => venues.find((venue) => venue.venueId === venueId)?.name;
  // The tapped venue is in the URL (?venue=wynn), so Back closes its list.
  const tapped = venues.find((venue) => venue.venueId === search.get("venue"));
  const tappedEntries = day.venues.find((at) => at.venueId === tapped?.venueId)?.entries ?? [];
  const weekday = formatDate(chosen).split(" ")[0];
  const select = (venueId: string | null) =>
    setSearch(
      (current) => {
        const params = new URLSearchParams(current);
        if (venueId) params.set("venue", venueId);
        else params.delete("venue");
        return params;
      },
      { replace: true },
    );

  return (
    <>
      <DayChips dates={dates} chosen={chosen} />
      <section className="section">
        <div className="day-head">
          <h2 className="ghead big">
            <span className="day-name">{formatDate(chosen)}</span> <small>{dayCount === 1 ? "1 session" : `${dayCount} sessions`}</small>
          </h2>
          {toggle}
        </div>
        <div className="group campus">
          {loaded.state === "ready" ? (
            <CampusMap venues={loaded.venues} day={day} selected={tapped?.venueId ?? null} onSelect={select} />
          ) : (
            <div className="campus-wait">{loaded.state === "loading" ? "Loading the map…" : "The map could not load. The day is listed below."}</div>
          )}
        </div>
        <p className="gfoot map-key">
          <span className="key-monorail" aria-hidden="true" />
          Monorail: free with your re:Invent badge
        </p>
        <p className="gfoot">
          Shuttle routes and stops are in the AWS Events app; shuttles run between venues during conference hours.{" "}
          <a href={faq} target="_blank" rel="noreferrer">
            AWS's re:Invent FAQ
          </a>
        </p>
      </section>

      {tapped && (
        <section className="section">
          <h2 className="ghead">
            At {tapped.name} on {weekday}
            <button type="button" className="linkbtn" onClick={() => select(null)}>
              Close
            </button>
          </h2>
          {tappedEntries.length > 0 ? (
            <ul className="group">{tappedEntries.map(cell)}</ul>
          ) : (
            <div className="group">
              <div className="empty">
                <b>Nothing on your schedule here today</b>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="section">
        <h2 className="ghead">The day in order</h2>
        {dayCount === 0 ? (
          <div className="group">
            <div className="empty">
              <b>Nothing on this day</b>
              <p>Pick another day.</p>
            </div>
          </div>
        ) : (
          <ol className="group day-order">
            {day.allDay.map((entry) => (
              <li key={entry.sessionId}>
                <StopRow entry={entry} number={null} venue={name(entry.session.venueId)} />
              </li>
            ))}
            {day.stops.map((stop) => (
              <li key={stop.entry.sessionId}>
                <StopRow entry={stop.entry} number={stop.number} venue={name(stop.entry.session.venueId)} />
              </li>
            ))}
          </ol>
        )}
        {foot}
      </section>

      {day.unplaced.length > 0 && (
        <section className="section">
          <h2 className="ghead">Not on the map</h2>
          <ul className="group">{day.unplaced.map(cell)}</ul>
          <p className="gfoot">These are not at one of the six re:Invent venues the map shows.</p>
        </section>
      )}
    </>
  );
}

function StopRow({ entry, number, venue }: { entry: CalendarEntry; number: number | null; venue: string | undefined }) {
  const { session } = entry;
  const where = venue ?? (session.venue ? `${session.venue} (not on the map)` : "Venue not announced");
  return (
    <Link className="cell stop" to={sessionPath(session.sessionId)}>
      <span className={number === null ? "stop-n allday" : "stop-n"} aria-hidden="true">
        {number ?? "·"}
      </span>
      <span className="cellmain">
        <span className="stop-when">
          {number === null ? "All day" : formatTime(session.startsAt!)}
          {number !== null && session.endsAt && ` to ${formatTime(session.endsAt)}`}
        </span>
        <span className="celltitle">{sessionName(session)}</span>
        <span className="cellsub">
          {session.code && <span className="code">{session.code}</span>}
          {session.code && " · "}
          {where}
          {session.room && `, ${session.room}`}
        </span>
      </span>
    </Link>
  );
}
