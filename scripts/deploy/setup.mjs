#!/usr/bin/env node
// `npm run deploy:setup -- --account-id <id> [--dry-run]`: prepares the Void
// Projects Cloudflare account for Hallway (docs/process/deploy.md, ADR 0030).
//
// 1. Checks the account (account.mjs): named, not the owner's personal one,
//    visible to this machine's wrangler login, and called "Void Projects".
// 2. Finds the D1 database `hallway`, or creates it (location hint wnam, the
//    nearest to Las Vegas).
// 3. Writes the account id and the database's id into env.production of
//    apps/api/wrangler.jsonc, in place, comments kept.
// 4. Prints the owner's remaining steps.
//
// Safe to run twice: it lists before it creates, and writes only what changed.
// `--dry-run` checks the account and lists, and creates and writes nothing.
import process from "node:process";
import { parseArgs } from "node:util";
import { chooseAccount, confirmAccount, wranglerRunner } from "./account.mjs";
import { onlyCommittedConfig, problems, readConfig, setValue, writeConfig } from "./config.mjs";

export const databaseName = "hallway";
export const host = "hallway.voidprojects.ai";

export const usage = `Usage: npm run deploy:setup -- --account-id <id> [--dry-run]

--account-id (or CLOUDFLARE_ACCOUNT_ID) names the Void Projects account. See
docs/process/deploy.md.`;

/** JSON out of wrangler's output, which may print a banner before it. */
export function jsonOut(text) {
  const start = text.search(/[[{]/);
  if (start < 0) throw new Error(`wrangler printed no JSON:\n${text}`);
  return JSON.parse(text.slice(start));
}

/**
 * Finds or creates the database through `wrangler`, and returns the config
 * text with the account and database ids written in, and what it did.
 */
export function prepare({ wrangler, text, accountId, dryRun }) {
  const done = [];
  const find = () => jsonOut(wrangler(["d1", "list", "--json"])).find((d) => d.name === databaseName);
  let database = find();
  if (database) {
    done.push(`D1 ${databaseName}: found, ${database.uuid}`);
  } else if (dryRun) {
    done.push(`D1 ${databaseName}: would create`);
  } else {
    wrangler(["d1", "create", databaseName, "--location", "wnam"]);
    database = find();
    if (!database) throw new Error(`Created D1 ${databaseName}, then could not find it in \`wrangler d1 list\`.`);
    done.push(`D1 ${databaseName}: created, ${database.uuid}`);
  }
  let next = setValue(text, "account_id", accountId);
  if (database) next = setValue(next, "database_id", database.uuid);
  return { text: next, done };
}

export const ownerSteps = `The owner's steps left (docs/process/deploy.md has each in full):

  1. OWNER. Confirm the zone voidprojects.ai is in the Void Projects account
     (dashboard, Websites). The deploy adds the custom domain ${host}
     and its DNS record; it fails if the zone is elsewhere or a record named
     hallway already exists.
  2. OWNER. GitHub OAuth app (github.com > Settings > Developer settings >
     OAuth Apps > New), under the Void Projects organisation:
       Homepage URL               https://${host}
       Authorization callback URL https://${host}/api/auth/github/callback
  3. OWNER. LinkedIn app (linkedin.com/developers), products "Sign In with
     LinkedIn using OpenID Connect" (and later "Share on LinkedIn"):
       Authorized redirect URLs   https://${host}/api/auth/linkedin/callback
                                  https://${host}/api/me/share/post/callback
       Privacy policy URL         https://${host}/privacy
  4. OWNER. Fill in the contact address on the privacy page
     (apps/web/src/screens/Privacy.tsx, \`contactEmail\`) and merge it.
  5. Commit apps/api/wrangler.jsonc on a branch and merge it.
  6. npm run deploy -- --account-id <id>
  7. npm run deploy:secrets      (paste each secret at the hidden prompt)
  8. npm run smoke -- https://${host}`;

async function main() {
  let options;
  try {
    ({ values: options } = parseArgs({
      options: { "account-id": { type: "string" }, "dry-run": { type: "boolean" }, help: { type: "boolean" } },
    }));
  } catch (error) {
    console.error(`${error.message}\n\n${usage}`);
    process.exit(2);
  }
  if (options.help) {
    console.log(usage);
    return;
  }
  const { text, config } = await readConfig();
  // Setup may move the config to the named account, so it does not have to agree.
  const chosen = chooseAccount({ flag: options["account-id"], env: process.env, configured: null });
  if (chosen.refused) {
    console.error(`${chosen.refused}\n\n${usage}`);
    process.exit(2);
  }
  const { accountId } = chosen;
  const previous = config.env?.production?.account_id;
  if (previous && previous !== "set-by-deploy-setup" && previous !== accountId) {
    console.log(`Note: wrangler.jsonc named account ${previous}; it will name ${accountId}.`);
  }

  onlyCommittedConfig();
  const wrangler = wranglerRunner({ accountId });
  const account = confirmAccount(wrangler, accountId);
  console.log(`Account: ${account.name} (${accountId})${account.email ? `, logged in as ${account.email}` : ""}\n`);

  const dryRun = Boolean(options["dry-run"]);
  const result = prepare({ wrangler, text, accountId, dryRun });
  for (const line of result.done) console.log(line);

  if (dryRun) console.log("\nDry run: nothing created, wrangler.jsonc unchanged.");
  else if (result.text !== text) {
    await writeConfig(result.text);
    console.log("\nWrote account_id and database_id into env.production of apps/api/wrangler.jsonc. Commit it.");
  } else console.log("\napps/api/wrangler.jsonc already says this.");

  if (!dryRun) {
    const left = problems((await readConfig()).config);
    console.log(left.length > 0 ? `\nStill wrong before a deploy: ${left.join("; ")}.` : "\nThe production config is complete.");
  }
  console.log(`\n${ownerSteps}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
