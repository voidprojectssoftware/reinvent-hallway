# Deploying Hallway

The runbook for production (ADR 0030): one Worker, `hallway`, on the Void
Projects Cloudflare account (Workers Paid), at `https://hallway.voidprojects.ai`,
with sign-in by GitHub and LinkedIn only.

**OWNER** marks a step only the owner can do. The rest the owner or the
orchestrator runs from a checkout of the branch being shipped. **Builders never
run setup, secrets or a real deploy, never run `wrangler login`, and never
create anything in a real account**: this machine's wrangler login reaches the
owner's accounts. Builders check a change with `npm run deploy -- --dry-run`
and `node --test scripts/deploy/deploy.test.mjs` (a fake wrangler on PATH).
The committed `wrangler.jsonc` carries production's real ids, and the tests
check it as it is; a test that needs a config setup has not written runs
against a temp copy with the placeholders, named by `HALLWAY_DEPLOY_CONFIG`
(#125). A script handed such a copy only checks it and refuses: it never
reaches wrangler.

The scripts are in `scripts/deploy/`. Every one that touches Cloudflare names
the account explicitly, refuses the owner's personal account by id, and asks
`wrangler whoami` whether the account is visible **and named exactly "Void
Projects"** before it does anything else.

```mermaid
flowchart TD
  A["OWNER: OAuth apps on GitHub and LinkedIn<br/>(callbacks below)"] --> S
  Z["OWNER: zone voidprojects.ai is in<br/>the Void Projects account"] --> S
  S["npm run deploy:setup -- --account-id ID<br/>whoami: name is 'Void Projects'?<br/>finds or creates D1 'hallway'<br/>writes account_id, database_id"] --> C["commit wrangler.jsonc<br/>(and the privacy contact) by PR"]
  C --> D["npm run deploy -- --account-id ID<br/>npm ci, verify, tiles, build<br/>d1 migrations apply --remote<br/>wrangler deploy --env production"]
  D --> K["npm run deploy:secrets<br/>hidden prompt, stdin to<br/>wrangler secret put --env production"]
  K --> M["npm run smoke -- https://hallway.voidprojects.ai"]
  M -->|all 7 ok| L["OWNER: sign in with GitHub and LinkedIn"]
  M -->|a FAIL| R["fix, or roll back (below)"]
```

## Before the first deploy

1. **OWNER.** Check the zone `voidprojects.ai` is in the Void Projects account
   (dashboard, Account home, Domains). The deploy attaches the custom domain
   `hallway.voidprojects.ai` and creates its DNS record itself; it fails if
   the zone is in another account or a record named `hallway` already exists.
2. **OWNER.** Create the GitHub OAuth app (github.com, the Void Projects
   organisation, Settings, Developer settings, OAuth Apps, New OAuth App):
   - Application name `Hallway`, Homepage URL `https://hallway.voidprojects.ai`
   - Authorization callback URL `https://hallway.voidprojects.ai/api/auth/github/callback`

   Generate a client secret and keep both values for step 9.
3. **OWNER.** Create the LinkedIn app (linkedin.com/developers, company page
   Void Projects), product **Sign In with LinkedIn using OpenID Connect**:
   - Authorized redirect URLs, on the Auth tab:
     `https://hallway.voidprojects.ai/api/auth/linkedin/callback` and
     `https://hallway.voidprojects.ai/api/me/share/post/callback`
   - Privacy policy URL: `https://hallway.voidprojects.ai/privacy`

   **Share on LinkedIn** can wait: production has `LINKEDIN_POSTING=0` until it
   is granted (#18), and then it is a one-line change to `wrangler.jsonc`.
4. **OWNER.** Fill in the address people email to delete their account:
   `contactEmail` in `apps/web/src/screens/Privacy.tsx`. Until then the page
   says "[contact address to come]".
5. Check the login sees the account, then set it up:

   ```bash
   npx wrangler whoami
   npm run deploy:setup -- --account-id 49282d798162eda42b6ff7c4e2050139 --dry-run
   npm run deploy:setup -- --account-id 49282d798162eda42b6ff7c4e2050139
   ```

   It prints `Account: Void Projects (...)`, finds or creates the D1 database
   `hallway` (location hint `wnam`), and writes `account_id` and
   `database_id` into `env.production` of `apps/api/wrangler.jsonc`, in
   place, comments kept. It then lists anything still wrong with the
   production config and prints the owner steps. Running it again creates
   nothing and changes nothing.
6. Commit `apps/api/wrangler.jsonc` (and step 4's change) on a branch and
   merge it by pull request, so the deployed config is the one on `main`.

## The first deploy

7. From a clean checkout of what is being shipped:

   ```bash
   npm run deploy -- --account-id 49282d798162eda42b6ff7c4e2050139
   ```

   It refuses before doing anything if the account is not Void Projects, is
   not the one `wrangler.jsonc` names, or the production config has a
   problem (ids unset, `DEV_SIGN_IN` present, a secret written as a var,
   observability on, no custom domain). Then, stopping at the first failure:
   `npm ci`, `npm run verify`, `npm run tiles` (the map's streets, ADR 0029; it prints the Protomaps
   build used and records it in `tiles/source.json`, falling back to the
   newest daily build when the pin has expired),
   `npm run build` (the web app and the card fonts, ADR 0012),
   `wrangler d1 migrations apply DB --remote --env production`, and
   `wrangler deploy --env production`. wrangler prints the custom domain.
8. Until the secrets are in, `/api/auth/options` lists no provider and the
   sign-in screen says signing in is not open yet. That is expected.
9. **OWNER** (or the orchestrator with the values in hand). Set the four
   secrets:

   ```bash
   npm run deploy:secrets
   ```

   It asks for `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`,
   `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET` in turn at a prompt that
   shows nothing, and pipes each to `wrangler secret put <NAME> --env
   production` on stdin. Values are never arguments, never printed, never
   written to a file. One secret again: `npm run deploy:secrets --
   GITHUB_CLIENT_SECRET`. Each `secret put` deploys a new version by itself.
10. Smoke it:

    ```bash
    npm run smoke -- https://hallway.voidprojects.ai
    ```

    Seven checks: the event answers 200; `/api/auth/options` lists exactly
    github and linkedin with dev sign-in off; `POST /api/dev/sign-in` answers
    404; `/api/docs` 200; `/@nobody` is the app with 404; `/og/x.png` is not a
    5xx; `/privacy` is the app with 200. Exit 1 on any failure.
11. **OWNER.** Sign in with GitHub, then add LinkedIn in Settings, and check
    `/privacy` reads right.

## Later deploys

`npm run deploy -- --account-id 49282d798162eda42b6ff7c4e2050139` from a
checkout of `main`, then `npm run smoke -- https://hallway.voidprojects.ai`.
Migrations already applied are skipped. There is no deploy workflow in GitHub
Actions; adding one needs the owner.

## Dry run (anyone, any time)

```bash
npm run deploy -- --dry-run
```

Prints what a real deploy would refuse and run, lists `migrations/`, builds
the web app and runs `wrangler deploy --dry-run --env production`, which
bundles the Worker and lists its bindings (DB, ASSETS and the three vars).
It reaches no account. With `--account-id <id>` it also runs `wrangler
whoami`, which only reads.

Production's config can be run locally with fake secrets:

```bash
printf 'GITHUB_CLIENT_ID=x\nGITHUB_CLIENT_SECRET=x\nLINKEDIN_CLIENT_ID=x\nLINKEDIN_CLIENT_SECRET=x\n' > apps/api/.dev.vars.production
npm run build
cd apps/api
CI=true npx wrangler d1 migrations apply DB --local --env production --persist-to ../../.wrangler/prod-smoke
npx wrangler dev --env production --local --port <free port> --persist-to ../../.wrangler/prod-smoke
npm run smoke -- http://127.0.0.1:<port>   # from the root: all 7 pass
```

`.dev.vars.production` is git-ignored. Against plain `npm run dev` the
dev sign-in check fails, as it should there.

## Rollback

From `apps/api`, with the account named:

```bash
CLOUDFLARE_ACCOUNT_ID=49282d798162eda42b6ff7c4e2050139 npx wrangler deployments list --env production
CLOUDFLARE_ACCOUNT_ID=49282d798162eda42b6ff7c4e2050139 npx wrangler rollback <version id> --env production
```

Rollback restores the Worker's code and assets, not the database: migrations
only move forward, and a migration that broke something is fixed by a new
one. Secrets belong to versions too: a version from before step 9 has none,
so roll back only to a version made after it, and check with
`npm run smoke` afterwards.

## Logs

Observability is off on purpose (ADR 0012): request logs would carry calendar
feed tokens. For a live problem, `CLOUDFLARE_ACCOUNT_ID=<id> npx wrangler tail
--env production` in `apps/api` streams requests while it runs and stores
nothing; know that it shows feed URLs on your screen.
