// Production's section of apps/api/wrangler.jsonc, read and written by the
// deploy scripts (docs/process/deploy.md, ADR 0030). The file keeps its
// comments: a write replaces one value in place and never reformats it.
// Adapted from void-crm's scripts/deploy/config.mjs.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The config wrangler deploys: the only one the scripts ever act on. */
export const committedConfigPath = fileURLToPath(new URL("../../apps/api/wrangler.jsonc", import.meta.url));

/**
 * The config the scripts read: the committed one, or for the tests a fixture
 * named by HALLWAY_DEPLOY_CONFIG (an unset copy in a temp dir, #125). wrangler
 * still deploys the committed file, so a script given a fixture checks it and
 * refuses, and never reaches an account (`onlyCommittedConfig`).
 */
export const configPath = process.env.HALLWAY_DEPLOY_CONFIG ? resolve(process.env.HALLWAY_DEPLOY_CONFIG) : committedConfigPath;

/** Throws unless the scripts are reading the committed config; called before anything reaches wrangler. */
export function onlyCommittedConfig(path = configPath) {
  if (path !== committedConfigPath) {
    throw new Error(
      `HALLWAY_DEPLOY_CONFIG names ${path}, not apps/api/wrangler.jsonc. A fixture config is only checked, never acted on: unset HALLWAY_DEPLOY_CONFIG.`,
    );
  }
}

/** What account_id and database_id hold until `npm run deploy:setup` writes them. */
export const placeholder = "set-by-deploy-setup";

/** The secrets production reads, set by `npm run deploy:secrets` (ADR 0030). */
export const productionSecrets = ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"];

/** JSON with comments and trailing commas, as wrangler reads it. */
export function parseJsonc(text) {
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      out += char;
      if (char === "\\") out += text[++i] ?? "";
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
      out += char;
    } else if (char === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (char === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2) + 1;
      if (i === 0) throw new Error("An unclosed /* comment.");
    } else {
      out += char;
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

export async function readConfig(path = configPath) {
  const text = await readFile(path, "utf8");
  return { text, config: parseJsonc(text) };
}

/**
 * Why this config must not be deployed to production, in words; empty when
 * it may be. A local-only setting that reaches production is a refusal, not
 * a warning: DEV_SIGN_IN believes whoever asks (ADR 0008).
 */
export function problems(config) {
  const production = config.env?.production;
  if (!production) return ["there is no env.production section"];
  const found = [];
  if (production.name !== "hallway") found.push(`the Worker's name is ${JSON.stringify(production.name)}, not "hallway"`);
  if (!production.account_id || production.account_id === placeholder) found.push("account_id is not set (run `npm run deploy:setup`)");
  const db = production.d1_databases?.find((d) => d.binding === "DB");
  if (!db) found.push("there is no D1 binding DB");
  else if (!db.database_id || db.database_id === placeholder) found.push("the D1 database_id is not set (run `npm run deploy:setup`)");
  const vars = production.vars ?? {};
  if ("DEV_SIGN_IN" in vars || "DEV_SIGN_IN" in (config.vars ?? {})) found.push("DEV_SIGN_IN is set; it must never be in wrangler.jsonc");
  if ("LINKEDIN_FAKE_URL" in vars) found.push("LINKEDIN_FAKE_URL is set; it is for local runs only");
  for (const name of productionSecrets) {
    if (name in vars) found.push(`${name} is a var; it is a secret (npm run deploy:secrets)`);
  }
  if (!vars.SESSION_URL_TEMPLATE?.includes("{code}")) found.push("SESSION_URL_TEMPLATE is missing or has no {code}");
  if (production.observability?.enabled !== false) found.push("observability is not off (ADR 0012: logs would carry calendar feed tokens)");
  const custom = (production.routes ?? []).some((r) => r.pattern === "hallway.voidprojects.ai" && r.custom_domain === true);
  if (!custom) found.push("there is no custom domain route for hallway.voidprojects.ai");
  return found;
}

/**
 * Replaces the value of `"key": "..."` inside env.production, where each key
 * this writes appears exactly once, so a write can never land on the wrong
 * section.
 */
export function setValue(text, key, value) {
  const start = text.indexOf('"production"');
  if (start < 0) throw new Error("wrangler.jsonc has no production section to write.");
  const head = text.slice(0, start);
  const tail = text.slice(start);
  const pattern = new RegExp(`("${key}"\\s*:\\s*)"[^"]*"`, "g");
  const matches = tail.match(pattern) ?? [];
  if (matches.length !== 1) throw new Error(`Expected one "${key}" in env.production to write, found ${matches.length}.`);
  return head + tail.replace(pattern, (_all, before) => `${before}${JSON.stringify(value)}`);
}

export async function writeConfig(text, path = configPath) {
  parseJsonc(text); // never write a file wrangler cannot read
  await writeFile(path, text);
}
