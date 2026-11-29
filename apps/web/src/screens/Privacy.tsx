// Privacy (issue #121): what Hallway keeps, what it never keeps, who sees
// what, and how to have it deleted. Public, signed in or not; linked from
// sign-in and Settings, and LinkedIn's app form names its URL.
//
// Every sentence here is a claim about the code, so a change to what Hallway
// stores or shows changes this page in the same pull request. Where each one
// is held: the tables in packages/infrastructure/src/persistence/d1/entities/,
// ADR 0004 (the reduced LinkedIn import), ADR 0008 (hashed tokens), ADR 0012
// (observability off, previews as the anonymous view), ADR 0018 (what comes
// from each provider), ADR 0019 (follows), ADR 0026 (no LinkedIn token kept).
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Screen } from "../shell/Screen.tsx";

/**
 * Where to ask for deletion. The owner fills it in before launch
 * (docs/process/deploy.md); until then the page says so plainly.
 */
const contactEmail: string | null = null;

const updated = "29 November 2026";

export function Privacy() {
  return (
    <Screen title="Privacy" back={null} sub={`What Hallway keeps about you, who sees it, and how to have it deleted. Updated ${updated}.`}>
      <Part heading="What Hallway keeps">
        <p>
          <b>From the account you sign in with</b> (GitHub or LinkedIn): your name, your picture's address, your email if that account
          says it is verified, the account's id, and on GitHub your username. From GitHub, also the list of accounts you follow there,
          read when you sign in or link it.
        </p>
        <p>
          <b>What you add yourself:</b> your handle, display name, headline, a LinkedIn profile address if you give one, and who can see
          your week.
        </p>
        <p>
          <b>What your agent sends:</b> the re:Invent sessions you marked as favorites or reserved, with each session's details as AWS
          lists them (code, title, time, room, speakers, description), which sessions you hid, and when you last synced.
        </p>
        <p>
          <b>Your network:</b> the people you are connected to, connection requests, and the people you follow from GitHub or from your
          LinkedIn import.
        </p>
        <p>
          <b>If you import your LinkedIn connections</b> (the Connections.csv LinkedIn lets you download), only three things about each
          person are kept: their profile address, their name, and a one-way hash of their email. Everything else in the file is dropped
          as it is read. These are people who have not signed up, so Hallway uses them only to suggest who you might know.
        </p>
        <p>
          <b>To keep you signed in and your links working:</b> your sign-in sessions and agent tokens, stored only as hashes; your
          calendar link and share link; and, while you approve a LinkedIn post, its text for up to ten minutes.
        </p>
      </Part>

      <Part heading="What Hallway never keeps">
        <ul>
          <li>Your AWS sign-in. Your agent reads your re:Invent schedule from AWS itself and sends Hallway only what it found.</li>
          <li>
            Your GitHub or LinkedIn access tokens. Each is used once, to read your profile (or to post, when you ask), and thrown away.
          </li>
          <li>Your posts, messages or contacts on any of those services, beyond the LinkedIn import above when you choose to upload it.</li>
          <li>Request logs. Hallway runs on Cloudflare with its request logging turned off, and has no analytics, ads or trackers.</li>
        </ul>
      </Part>

      <Part heading="Who sees what">
        <p>You choose who sees your week in Settings:</p>
        <ul>
          <li>
            <b>Anyone</b>: anyone with your link.
          </li>
          <li>
            <b>My network</b> (the default): your connections, and the people you follow. Someone following you does not let them in.
          </li>
          <li>
            <b>Only me</b>: no one else, and you are not counted as going.
          </li>
        </ul>
        <p>
          A session you hide is seen by no one but you, whatever you chose. Your name, handle, headline and picture are on your page
          for anyone who has the link. A link preview or share picture shows only what a stranger could see. Your calendar link shows
          your week to whoever has it, so reset it in Settings if it gets out.
        </p>
        <p>
          Session details your agent sends become part of Hallway's shared session list, which anyone can search. Who sent them is not
          shown.
        </p>
      </Part>

      <Part heading="Changing it or deleting it">
        <p>
          In Settings you can change who sees your week, revoke agent tokens, reset your calendar link, and remove a sign-in method you no longer use.
          Your agent removes a session from Hallway by syncing without it.
        </p>
        <p>
          To delete your account and everything above, email{" "}
          {contactEmail ? <a href={`mailto:${contactEmail}`}>{contactEmail}</a> : <b>[contact address to come]</b>} from the email on
          your account, or say your handle. Hallway deletes it and replies when it is done.
        </p>
      </Part>

      <Part heading="Who runs it">
        <p>
          Hallway is made by{" "}
          <a href="https://voidprojects.ai" target="_blank" rel="noopener">
            Void Projects
          </a>
          . It is not made by or affiliated with AWS.
        </p>
      </Part>

      <section className="section">
        <ul className="group">
          <li>
            <Link className="cell action lead" to="/">
              Go to Hallway
            </Link>
          </li>
        </ul>
      </section>
    </Screen>
  );
}

function Part({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section className="section">
      <h2 className="ghead big">{heading}</h2>
      <div className="group doc-part">{children}</div>
    </section>
  );
}
