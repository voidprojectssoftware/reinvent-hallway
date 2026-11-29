// The deploy scripts against a fake `wrangler` (and a fake `npm`) on PATH,
// each a small script that records its arguments, its stdin and the account
// it was given, and answers from a made-up account. Nothing here reaches
// Cloudflare. Every id is made up except the personal account's, which is
// written down only to be refused, and the Void Projects account's, which the
// committed config names.
//
// The committed apps/api/wrangler.jsonc carries production's real ids (#125).
// A test that needs a config setup has not touched yet runs against `unset`,
// a copy with both ids put back to the placeholder, written to a temp dir and
// handed to a script by HALLWAY_DEPLOY_CONFIG.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { accountName, chooseAccount, confirmAccount, personalAccountId, voidProjectsAccountId, wranglerRunner } from "./account.mjs";
import { committedConfigPath, configPath, onlyCommittedConfig, parseJsonc, placeholder, problems, readConfig, setValue } from "./config.mjs";
import { migrations, plan, run } from "./deploy.mjs";
import { setSecrets } from "./secrets.mjs";
import { prepare } from "./setup.mjs";
import { smoke } from "./smoke.mjs";

const scripts = fileURLToPath(new URL(".", import.meta.url));
const voidAccount = "0123456789abcdef0123456789abcdef";
const otherAccount = "fedcba9876543210fedcba9876543210";
const dbId = "11111111-2222-3333-4444-555555555555";

const bin = mkdtempSync(join(tmpdir(), "hallway-fake-wrangler-"));
after(() => rmSync(bin, { recursive: true, force: true }));

// The fake: appends one JSON line per call to $FAKE_LOG, keeps the account's
// databases in $FAKE_D1, and answers whoami from $FAKE_ACCOUNTS.
const fake = (tool) => `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
let stdin = "";
if (args[0] === "secret") stdin = fs.readFileSync(0, "utf8");
fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ tool: ${JSON.stringify(tool)}, args, stdin, account: process.env.CLOUDFLARE_ACCOUNT_ID ?? null, cwd: process.cwd() }) + "\\n");
if (${JSON.stringify(tool)} === "npm") process.exit(0);
const d1 = () => (fs.existsSync(process.env.FAKE_D1) ? JSON.parse(fs.readFileSync(process.env.FAKE_D1, "utf8")) : []);
const [a, b, c] = args;
if (a === "whoami") console.log(JSON.stringify({ loggedIn: true, authType: "OAuth Token", email: "olive.owner@example.com", accounts: JSON.parse(process.env.FAKE_ACCOUNTS) }));
else if (a === "d1" && b === "list") console.log("banner line\\n" + JSON.stringify(d1()));
else if (a === "d1" && b === "create") fs.writeFileSync(process.env.FAKE_D1, JSON.stringify([...d1(), { uuid: "${dbId}", name: c }]));
else if (a === "secret" || a === "deploy" || (a === "d1" && b === "migrations")) console.log("ok");
else { console.error("fake wrangler: unexpected " + args.join(" ")); process.exit(9); }
`;
for (const tool of ["wrangler", "npm"]) {
  writeFileSync(join(bin, tool), fake(tool));
  chmodSync(join(bin, tool), 0o755);
}

const standardAccounts = [
  { id: personalAccountId, name: "Olive's Account" },
  { id: voidAccount, name: "Void Projects" },
];

/** A fresh recording, and the environment that puts the fakes first on PATH. */
function fakes({ accounts = standardAccounts, databases = [] } = {}) {
  const dir = mkdtempSync(join(bin, "run-"));
  const log = join(dir, "calls.jsonl");
  const d1 = join(dir, "d1.json");
  writeFileSync(log, "");
  writeFileSync(d1, JSON.stringify(databases));
  const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, FAKE_LOG: log, FAKE_D1: d1, FAKE_ACCOUNTS: JSON.stringify(accounts) };
  delete env.CLOUDFLARE_ACCOUNT_ID;
  delete env.HALLWAY_DEPLOY_CONFIG;
  const calls = () =>
    readFileSync(log, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  return { env, calls };
}

const cli = (script, args, env, input) =>
  spawnSync(process.execPath, [join(scripts, script), ...args], { env, encoding: "utf8", input });

/** The committed config as it was before setup: both ids the placeholder. */
const unsetText = async () => {
  const { text } = await readConfig(committedConfigPath);
  return setValue(setValue(text, "account_id", placeholder), "database_id", placeholder);
};

/** Writes `text` to a temp file and returns its path, for HALLWAY_DEPLOY_CONFIG. */
const fixture = (text) => {
  const path = join(mkdtempSync(join(bin, "config-")), "wrangler.jsonc");
  writeFileSync(path, text);
  return path;
};

const filledConfig = async () => setValue(setValue(await unsetText(), "account_id", voidAccount), "database_id", dbId);

describe("the production config", () => {
  test("the committed config never enables dev sign-in, names the Void Projects account, and is ready to deploy", async () => {
    assert.equal(configPath, committedConfigPath, "the tests read the committed config unless they hand a script a fixture");
    const { config } = await readConfig(committedConfigPath);
    const production = config.env.production;
    assert.equal(production.name, "hallway");
    assert.ok(!("DEV_SIGN_IN" in (production.vars ?? {})), "DEV_SIGN_IN must never be a production var");
    assert.ok(!("DEV_SIGN_IN" in (config.vars ?? {})), "DEV_SIGN_IN must never be a top-level var either");
    assert.ok(!("LINKEDIN_FAKE_URL" in (production.vars ?? {})), "LINKEDIN_FAKE_URL is for local runs only");
    for (const name of ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"]) {
      assert.ok(!(name in (production.vars ?? {})), `${name} is a secret, never a var`);
    }
    assert.equal(production.vars.LINKEDIN_POSTING, "0");
    assert.equal(production.vars.SHOW_SESSION_DESCRIPTIONS, "1");
    assert.equal(production.vars.SESSION_URL_TEMPLATE, config.vars.SESSION_URL_TEMPLATE);
    assert.deepEqual(production.routes, [{ pattern: "hallway.voidprojects.ai", custom_domain: true }]);
    assert.equal(production.observability.enabled, false);
    assert.equal(production.workers_dev, false);
    assert.equal(production.account_id, voidProjectsAccountId, "production lives on the Void Projects account (ADR 0030)");
    assert.notEqual(production.account_id.toLowerCase(), personalAccountId, "never the owner's personal account");
    assert.deepEqual(chooseAccount({ flag: voidProjectsAccountId, env: {}, configured: production.account_id }), { accountId: voidProjectsAccountId });
    const db = production.d1_databases.find((d) => d.binding === "DB");
    assert.equal(db.database_name, "hallway");
    assert.match(db.database_id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    assert.equal(parseJsonc(readFileSync(committedConfigPath, "utf8")).d1_databases[0].database_id, undefined, "the local binding gets no id");
    assert.deepEqual(problems(config), []);
  });

  test("a config setup has not written lists both ids as its only problems", async () => {
    assert.deepEqual(problems(parseJsonc(await unsetText())), [
      "account_id is not set (run `npm run deploy:setup`)",
      "the D1 database_id is not set (run `npm run deploy:setup`)",
    ]);
  });

  test("a script given a fixture config only checks it, never acts on it", () => {
    assert.doesNotThrow(() => onlyCommittedConfig(committedConfigPath));
    assert.throws(() => onlyCommittedConfig(join(bin, "wrangler.jsonc")), /only checked, never acted on/);
  });

  test("a config with DEV_SIGN_IN, a secret as a var or observability on is refused", async () => {
    const config = parseJsonc(await filledConfig());
    assert.deepEqual(problems(config), []);
    const broken = structuredClone(config);
    broken.env.production.vars.DEV_SIGN_IN = "1";
    broken.env.production.vars.GITHUB_CLIENT_SECRET = "x";
    broken.env.production.observability.enabled = true;
    const found = problems(broken).join("\n");
    assert.match(found, /DEV_SIGN_IN is set/);
    assert.match(found, /GITHUB_CLIENT_SECRET is a var/);
    assert.match(found, /observability is not off/);
  });

  test("a write changes one value inside env.production and keeps every comment", async () => {
    const text = await unsetText();
    const next = await filledConfig();
    assert.equal(next.split("\n").length, text.split("\n").length);
    assert.ok(!next.includes(placeholder));
    assert.equal(parseJsonc(next).d1_databases[0].database_id, undefined, "the local binding gets no id");
  });
});

describe("the account", () => {
  test("must be named: wrangler's default is never used", () => {
    assert.match(chooseAccount({ env: {}, configured: null }).refused, /Name the Void Projects account/);
  });

  test("is never the owner's personal account", () => {
    assert.match(chooseAccount({ flag: personalAccountId.toUpperCase(), env: {} }).refused, /personal/);
    assert.match(chooseAccount({ env: { CLOUDFLARE_ACCOUNT_ID: personalAccountId } }).refused, /personal/);
  });

  test("must agree with the account wrangler.jsonc names", () => {
    assert.match(chooseAccount({ flag: otherAccount, env: {}, configured: voidAccount }).refused, /deploys to account/);
    assert.deepEqual(chooseAccount({ flag: voidAccount, env: {}, configured: placeholder }), { accountId: voidAccount });
  });

  test("whoami, through the fake wrangler on PATH, must show it named Void Projects", () => {
    const { env, calls } = fakes({ accounts: [{ id: voidAccount, name: "Void Projects Old" }, { id: otherAccount, name: accountName }] });
    assert.throws(() => confirmAccount(wranglerRunner({ accountId: voidAccount, env }), voidAccount), /is "Void Projects Old", not "Void Projects"/);
    assert.throws(() => confirmAccount(wranglerRunner({ accountId: "a".repeat(32), env }), "a".repeat(32)), /cannot see account/);
    assert.deepEqual(confirmAccount(wranglerRunner({ accountId: otherAccount, env }), otherAccount), {
      name: "Void Projects",
      email: "olive.owner@example.com",
    });
    assert.deepEqual(calls()[0].args, ["whoami", "--json"]);
    assert.equal(calls()[0].account, voidAccount, "wrangler is always given the account");
  });
});

describe("npm run deploy:setup", () => {
  test("refuses an account not called Void Projects before listing or creating anything", () => {
    const { env, calls } = fakes({ accounts: [{ id: otherAccount, name: "Someone Else" }] });
    const result = cli("setup.mjs", ["--account-id", otherAccount], env);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /is "Someone Else", not "Void Projects"/);
    assert.deepEqual(
      calls().map((c) => c.args.join(" ")),
      ["whoami --json"],
    );
  });

  test("refuses the personal account without asking wrangler at all", () => {
    const { env, calls } = fakes();
    const result = cli("setup.mjs", ["--account-id", personalAccountId], env);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /personal Cloudflare account/);
    assert.deepEqual(calls(), []);
  });

  test("--dry-run checks the account and lists, and creates nothing", () => {
    const { env, calls } = fakes();
    const result = cli("setup.mjs", ["--account-id", voidAccount, "--dry-run"], env);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Account: Void Projects/);
    assert.match(result.stdout, /D1 hallway: would create/);
    assert.match(result.stdout, /callback URL https:\/\/hallway\.voidprojects\.ai\/api\/auth\/github\/callback/);
    assert.deepEqual(
      calls().map((c) => c.args.join(" ")),
      ["whoami --json", "d1 list --json"],
    );
  });

  test("creates the database when missing and writes both ids; a second run creates nothing and changes nothing", async () => {
    const text = await unsetText();
    const { env, calls } = fakes();
    const wrangler = wranglerRunner({ accountId: voidAccount, env });
    const once = prepare({ wrangler, text, accountId: voidAccount, dryRun: false });
    assert.equal(parseJsonc(once.text).env.production.account_id, voidAccount);
    assert.equal(parseJsonc(once.text).env.production.d1_databases[0].database_id, dbId);
    const twice = prepare({ wrangler, text: once.text, accountId: voidAccount, dryRun: false });
    assert.equal(twice.text, once.text);
    assert.match(twice.done[0], /found/);
    const creates = calls().filter((c) => c.args[1] === "create");
    assert.equal(creates.length, 1);
    assert.deepEqual(creates[0].args, ["d1", "create", "hallway", "--location", "wnam"]);
  });
});

describe("npm run deploy", () => {
  test("refuses while setup has not written the ids, and runs nothing", async () => {
    const { env, calls } = fakes();
    const result = cli("deploy.mjs", ["--account-id", voidAccount], { ...env, HALLWAY_DEPLOY_CONFIG: fixture(await unsetText()) });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /account_id is not set/);
    assert.match(result.stderr, /database_id is not set/);
    assert.deepEqual(calls(), []);
  });

  test("refuses a fixture config even when it is complete, and runs nothing", async () => {
    const { env, calls } = fakes();
    const result = cli("deploy.mjs", ["--account-id", voidAccount], { ...env, HALLWAY_DEPLOY_CONFIG: fixture(await filledConfig()) });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /only checked, never acted on/);
    assert.deepEqual(calls(), []);
  });

  test("refuses the personal account", () => {
    const { env, calls } = fakes();
    const result = cli("deploy.mjs", ["--account-id", personalAccountId], env);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /personal/);
    assert.deepEqual(calls(), []);
  });

  test("runs install, verify, tiles, build, remote migrations, deploy, in that order, on the named account", () => {
    const { env, calls } = fakes();
    const logged = [];
    run(plan({ dryRun: false }), { env: { ...env, CLOUDFLARE_ACCOUNT_ID: voidAccount }, log: (line) => logged.push(line) });
    assert.deepEqual(
      calls().map((c) => `${c.tool} ${c.args.join(" ")}`),
      [
        "npm ci",
        "npm run verify",
        "npm run tiles",
        "npm run build",
        "wrangler d1 migrations apply DB --remote --env production",
        "wrangler deploy --env production",
      ],
    );
    assert.ok(calls().every((c) => c.account === voidAccount));
  });

  test("stops at the first failing step", () => {
    const { env, calls } = fakes();
    const steps = [{ what: "fail", command: "false", args: [], cwd: "." }, ...plan({ dryRun: false })];
    assert.throws(() => run(steps, { env, log: () => {} }), /fail failed/);
    assert.deepEqual(calls(), []);
  });

  test("the dry run's plan reaches nothing remote", () => {
    const steps = plan({ dryRun: true });
    assert.ok(steps.every((s) => !s.remote));
    assert.deepEqual(steps.at(-1).args, ["deploy", "--dry-run", "--env", "production"]);
    assert.ok(migrations().length > 0);
    assert.ok(migrations().every((m) => m.endsWith(".sql")));
  });
});

describe("npm run deploy:secrets", () => {
  test("each value goes to wrangler's stdin only: never an argument, never logged", async () => {
    const { env, calls } = fakes();
    const values = { GITHUB_CLIENT_ID: "gh-id-made-up", GITHUB_CLIENT_SECRET: "gh-secret-made-up-123" };
    const logged = [];
    await setSecrets({
      names: Object.keys(values),
      ask: async (prompt) => values[prompt.replace(": ", "")],
      wrangler: wranglerRunner({ accountId: voidAccount, env }),
      log: (line) => logged.push(line),
    });
    assert.deepEqual(
      calls().map((c) => ({ args: c.args, stdin: c.stdin, account: c.account })),
      [
        { args: ["secret", "put", "GITHUB_CLIENT_ID", "--env", "production"], stdin: "gh-id-made-up", account: voidAccount },
        { args: ["secret", "put", "GITHUB_CLIENT_SECRET", "--env", "production"], stdin: "gh-secret-made-up-123", account: voidAccount },
      ],
    );
    assert.deepEqual(logged, ["Set GITHUB_CLIENT_ID.", "Set GITHUB_CLIENT_SECRET."]);
  });

  test("an empty value sets nothing", async () => {
    const { env, calls } = fakes();
    await assert.rejects(
      setSecrets({ names: ["LINKEDIN_CLIENT_SECRET"], ask: async () => "  ", wrangler: wranglerRunner({ accountId: voidAccount, env }), log: () => {} }),
      /was empty/,
    );
    assert.deepEqual(calls(), []);
  });

  test("a wrangler error that quotes the value has it blanked", () => {
    const failing = wranglerRunner({
      accountId: voidAccount,
      spawn: () => ({ status: 1, stdout: "", stderr: "bad value hunter2-made-up" }),
    });
    assert.throws(
      () => failing(["secret", "put", "X"], { input: "hunter2-made-up" }),
      (error) => !error.message.includes("hunter2") && error.message.includes("[secret]"),
    );
  });

  test("refuses while setup has not named the account, before asking for anything", async () => {
    const { env, calls } = fakes();
    const result = cli("secrets.mjs", [], { ...env, HALLWAY_DEPLOY_CONFIG: fixture(await unsetText()) }, "never-read\n");
    assert.equal(result.status, 2);
    assert.match(result.stderr, /deploy:setup/);
    assert.deepEqual(calls(), []);
  });
});

describe("npm run smoke", () => {
  const app = '<!doctype html><div id="root"></div>';
  const production = {
    "GET /api/events/reinvent2026": [200, "{}"],
    "GET /api/auth/options": [200, JSON.stringify({ devSignIn: false, providers: ["linkedin", "github"], linkedIn: true })],
    "POST /api/dev/sign-in": [404, "{}"],
    "GET /api/docs": [200, "<html>"],
    "GET /@nobody": [404, app],
    "GET /og/x.png": [404, ""],
    "GET /privacy": [200, app],
  };
  const serve = (answers) => async (url, init) => {
    const [status, body] = answers[`${init?.method ?? "GET"} ${new URL(url).pathname}`] ?? [500, ""];
    return new Response(body, { status });
  };

  test("passes against what production should answer", async () => {
    const results = await smoke("https://hallway.example", { fetch: serve(production) });
    assert.deepEqual(results.filter((r) => !r.ok), []);
    assert.equal(results.length, 7);
  });

  test("fails on dev sign-in, a third provider, a 500 card or a 200 for nobody", async () => {
    const results = await smoke("https://hallway.example", {
      fetch: serve({
        ...production,
        "POST /api/dev/sign-in": [200, "{}"],
        "GET /api/auth/options": [200, JSON.stringify({ devSignIn: false, providers: ["google", "github", "linkedin"] })],
        "GET /og/x.png": [500, ""],
        "GET /@nobody": [200, app],
      }),
    });
    assert.deepEqual(
      results.filter((r) => !r.ok).map((r) => r.name),
      ["sign-in offers exactly GitHub and LinkedIn", "dev sign-in is off", "an unknown person is the app with 404", "the share card renderer does not fail"],
    );
  });
});
