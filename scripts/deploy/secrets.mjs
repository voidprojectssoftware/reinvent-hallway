#!/usr/bin/env node
// `npm run deploy:secrets [-- NAME ...]`: sets production's sign-in secrets
// (ADR 0030): GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, LINKEDIN_CLIENT_ID and
// LINKEDIN_CLIENT_SECRET, or only the names given.
//
// Each value is read from a prompt that echoes nothing and goes straight to
// `wrangler secret put <NAME> --env production` on its stdin. It is never an
// argument (a process list shows those), never printed, never logged and
// never written to a file; a wrangler error that quoted it would have it
// replaced by "[secret]".
//
// The account is the one wrangler.jsonc names (written by `npm run
// deploy:setup`), checked like a deploy's (account.mjs). Without a terminal,
// stdin is read one value per line in the order above, so a password manager
// can pipe them in; nothing is echoed that way either.
import process from "node:process";
import { createInterface } from "node:readline";
import { chooseAccount, confirmAccount, wranglerRunner } from "./account.mjs";
import { onlyCommittedConfig, productionSecrets, readConfig } from "./config.mjs";

/** Reads one line from the terminal without echoing it. */
export function askHidden(prompt, { input = process.stdin, output = process.stderr } = {}) {
  return new Promise((resolve, reject) => {
    output.write(prompt);
    let value = "";
    input.setRawMode(true);
    input.resume();
    input.setEncoding("utf8");
    const done = (error) => {
      input.setRawMode(false);
      input.pause();
      input.off("data", onData);
      output.write("\n");
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") return done();
        if (char === "\u0003") return done(new Error("Stopped. Secrets already set stay set."));
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else if (char >= " ") value += char;
      }
    };
    input.on("data", onData);
  });
}

/** One value per line from a pipe, for each name in turn. */
function linesFrom(input) {
  const lines = createInterface({ input, terminal: false })[Symbol.asyncIterator]();
  return async () => {
    const next = await lines.next();
    if (next.done) throw new Error("stdin ended before every secret was given.");
    return next.value;
  };
}

/** Sets each named secret from `ask`, through `wrangler`; logs names only. */
export async function setSecrets({ names, ask, wrangler, log = console.log }) {
  for (const name of names) {
    const value = (await ask(`${name}: `)).trim();
    if (value === "") throw new Error(`${name} was empty; nothing was set for it. Run again with: npm run deploy:secrets -- ${name}`);
    wrangler(["secret", "put", name, "--env", "production"], { input: value });
    log(`Set ${name}.`);
  }
}

async function main() {
  const asked = process.argv.slice(2);
  const unknown = asked.filter((name) => !productionSecrets.includes(name));
  if (unknown.length > 0) {
    console.error(`Not a production secret: ${unknown.join(", ")}. They are: ${productionSecrets.join(", ")}.`);
    process.exit(2);
  }
  const names = asked.length > 0 ? asked : productionSecrets;
  const { config } = await readConfig();
  const configured = config.env?.production?.account_id;
  const chosen = chooseAccount({ flag: configured, env: {}, configured: null });
  if (chosen.refused) {
    console.error(`${chosen.refused}\nRun \`npm run deploy:setup -- --account-id <id>\` first.`);
    process.exit(2);
  }
  onlyCommittedConfig();
  const wrangler = wranglerRunner({ accountId: chosen.accountId });
  const account = confirmAccount(wrangler, chosen.accountId);
  console.log(`Setting ${names.length} secret(s) on the Worker hallway in ${account.name} (${chosen.accountId}). Nothing you type is shown.`);
  const ask = process.stdin.isTTY ? (prompt) => askHidden(prompt) : linesFrom(process.stdin);
  await setSecrets({ names, ask, wrangler });
  console.log("Done. wrangler deploys a new version with each secret; check with npm run smoke -- https://hallway.voidprojects.ai");
  process.stdin.destroy();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
