#!/usr/bin/env node
// `npm run deploy -- --account-id <id>`: builds and deploys Hallway to
// production (docs/process/deploy.md, ADR 0030). Only the owner or the
// orchestrator runs it; builders run `--dry-run`.
//
// Before acting it checks the account (account.mjs: named, not the personal
// one, the one wrangler.jsonc names, visible to `wrangler whoami` and called
// "Void Projects") and the production config (config.mjs: ids written, no
// DEV_SIGN_IN, observability off). Then, each step only after the last one
// succeeded:
//   npm ci; npm run verify; npm run tiles; npm run build;
//   wrangler d1 migrations apply DB --remote --env production;
//   wrangler deploy --env production.
// Safe to run twice: wrangler applies only migrations D1 has not recorded, and
// the same build deploys as a new version of the same Worker.
//
// `--dry-run` reaches no account (only `wrangler whoami`, when an account is
// named): it prints the plan, lists the migrations a deploy would offer to
// D1, builds the web app and runs `wrangler deploy --dry-run --env
// production`, which bundles the Worker and lists its bindings.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { delimiter, join } from "node:path";
import process from "node:process";
import { parseArgs } from "node:util";
import { chooseAccount, confirmAccount, root, wranglerRunner } from "./account.mjs";
import { onlyCommittedConfig, problems, readConfig } from "./config.mjs";

/** The migration files in migrations/, in the order D1 applies them. */
export const migrations = (dir = join(root, "migrations")) =>
  readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort();

/** The steps a deploy runs, in order. `remote` marks a step that changes the account. */
export function plan({ dryRun }) {
  const npm = (...args) => ({ command: "npm", args, cwd: "." });
  const wrangler = (...args) => ({ command: "wrangler", args: [...args, "--env", "production"], cwd: "apps/api" });
  if (dryRun) {
    return [
      { what: "Build the web app and copy the card fonts", ...npm("run", "build") },
      { what: "Bundle the Worker without uploading it", ...wrangler("deploy", "--dry-run") },
    ];
  }
  return [
    { what: "Install exactly the locked dependencies", ...npm("ci") },
    { what: "Run every check CI runs", ...npm("run", "verify") },
    { what: "Cut the campus map's tiles (ADR 0029)", ...npm("run", "tiles") },
    { what: "Build the web app with the tiles, and copy the card fonts", ...npm("run", "build") },
    { what: "Apply migrations/ to production's D1", remote: true, ...wrangler("d1", "migrations", "apply", "DB", "--remote") },
    { what: "Deploy the Worker", remote: true, ...wrangler("deploy") },
  ];
}

export function run(steps, { env, spawn = spawnSync, log = console.log }) {
  for (const step of steps) {
    log(`\n> ${step.what}: ${step.command} ${step.args.join(" ")}`);
    const result = spawn(step.command, step.args, {
      cwd: join(root, step.cwd),
      stdio: "inherit",
      env: {
        ...env,
        PATH: `${env.PATH ?? ""}${delimiter}${join(root, "node_modules/.bin")}`,
        // CI=true answers wrangler's "apply these migrations?" prompt, and
        // keeps it from asking anything else.
        CI: "true",
        WRANGLER_SEND_METRICS: "false",
      },
    });
    if (result.error) throw new Error(`${step.what}: could not run ${step.command}: ${result.error.message}`);
    if (result.status !== 0) throw new Error(`${step.what} failed (exit ${result.status ?? "signal"}). Nothing after it ran.`);
  }
}

async function main() {
  const { values } = parseArgs({ options: { "account-id": { type: "string" }, "dry-run": { type: "boolean" } } });
  const dryRun = Boolean(values["dry-run"]);
  const { config } = await readConfig();
  const configured = config.env?.production?.account_id;

  if (dryRun) {
    onlyCommittedConfig();
    const named = values["account-id"] ?? process.env.CLOUDFLARE_ACCOUNT_ID;
    if (named) {
      const chosen = chooseAccount({ flag: named, env: process.env, configured });
      if (chosen.refused) throw new Error(chosen.refused);
      const account = confirmAccount(wranglerRunner({ accountId: chosen.accountId }), chosen.accountId);
      console.log(`Account: ${account.name} (${chosen.accountId}).`);
    } else console.log("No account named: the dry run checks none.");
    const left = problems(config);
    console.log(left.length > 0 ? `A real deploy would refuse: ${left.join("; ")}.` : "The production config is complete.");
    console.log("\nA real deploy runs:");
    for (const step of plan({ dryRun: false })) console.log(`  ${step.remote ? "[remote] " : ""}${step.command} ${step.args.join(" ")}`);
    console.log(`\nMigrations in migrations/ (wrangler applies those D1 has not recorded):\n${migrations().map((m) => `  ${m}`).join("\n")}`);
    const env = { ...process.env };
    delete env.CLOUDFLARE_ACCOUNT_ID;
    run(plan({ dryRun }), { env });
    console.log("\nDry run: nothing reached Cloudflare.");
    return;
  }

  const chosen = chooseAccount({ flag: values["account-id"], env: process.env, configured });
  const refused = [chosen.refused, ...problems(config).map((p) => `Production config: ${p}.`)].filter(Boolean);
  if (refused.length > 0) {
    console.error(refused.join("\n"));
    process.exit(2);
  }
  onlyCommittedConfig();
  const account = confirmAccount(wranglerRunner({ accountId: chosen.accountId }), chosen.accountId);
  console.log(`Deploying Hallway to ${account.name} (${chosen.accountId})${account.email ? ` as ${account.email}` : ""}.`);
  run(plan({ dryRun }), { env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: chosen.accountId } });
  console.log("\nDeployed. Next: npm run deploy:secrets (first time), then npm run smoke -- https://hallway.voidprojects.ai");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
