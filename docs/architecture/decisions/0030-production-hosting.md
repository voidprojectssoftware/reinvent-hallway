# 0030. Production: one Worker at hallway.voidprojects.ai, deployed by script from a checkout

Date: 2026-11-29. Status: accepted.

Issue #121. The owner, 2026-11-29, the day before re:Invent: host on the Void
Projects Cloudflare account on Workers Paid at `hallway.voidprojects.ai`, and
sign in with GitHub and LinkedIn only for now. Workers Paid was already needed
for the share card's CPU (ADR 0012).

## Decision

- **`env.production` in `apps/api/wrangler.jsonc`** is the only production
  config: Worker `hallway`, D1 `hallway`, a custom domain route, the three
  vars (`SESSION_URL_TEMPLATE`, `SHOW_SESSION_DESCRIPTIONS=1`,
  `LINKEDIN_POSTING=0` until Share on LinkedIn is granted), `workers_dev` and
  preview URLs off so there is one origin for the OAuth redirects and
  cookies, and observability off (ADR 0012). The top level stays the local
  config `npm run dev` uses. `account_id` and `database_id` are written by
  `npm run deploy:setup`, never by hand.
- **Four scripts, adapted from void-crm's (its ADR 0036)**, in
  `scripts/deploy/`: `deploy:setup` (find or create D1, write the ids),
  `deploy` (npm ci, verify, tiles, build, remote migrations, deploy),
  `deploy:secrets` (hidden prompt to `wrangler secret put` on stdin) and
  `smoke`. void-crm has no secrets script; this one exists because the four
  OAuth values must not pass through shell history, a process list or a file.
- **The account is checked by name.** Every script that reaches Cloudflare
  names the account (`--account-id`, or the config's for secrets), refuses
  the owner's personal account by id, and refuses unless `wrangler whoami`
  lists it named exactly "Void Projects". wrangler always gets
  `CLOUDFLARE_ACCOUNT_ID`, so it never chooses.
- **Production can never have dev sign-in.** `DEV_SIGN_IN` is absent from
  `wrangler.jsonc`; `scripts/deploy/deploy.test.mjs` fails if it appears, the
  deploy refuses a config with it, and the smoke test checks
  `POST /api/dev/sign-in` answers 404. The loopback rule (ADR 0008) still
  stands behind all three.
- **Deploys run from a checkout by the owner or the orchestrator**, not from
  CI: there is no deploy workflow yet. Builders run only `--dry-run` and the
  tests, which use a fake wrangler on PATH.
- **A public `/privacy` page** in the web app says what is kept, what never
  is, who sees what and how to ask for deletion (by email; there is no
  self-serve delete yet). LinkedIn's app form requires its URL.

## Consequences

- First deploy: `docs/process/deploy.md`. The owner creates the OAuth apps,
  confirms the zone, and fills in the privacy contact.
- The share card's fallback fonts (20 MB, ADR 0012) and the map tiles
  (ADR 0029) ship as static assets. The dry run of 2026-11-29, without the
  tiles, read 729 asset files and a 5,597 KiB Worker upload (1,688 KiB
  gzipped); the tiles add about 100 files and 3.4 MiB of assets.
- Rejected: Pages (the API, MCP and share cards need a Worker, ADR 0002);
  a `deploy.yml` on push (the owner has not asked for one); keeping the
  workers.dev address alongside the custom domain (OAuth redirect URIs name
  one host, and sign-in there would fail).
