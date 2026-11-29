// Which Cloudflare account a deploy script acts on, and the checks that keep
// it off the wrong one (ADR 0030). This machine's wrangler login sees two
// accounts, Void Projects and the owner's personal one, where Hallway must
// never go. So the account is always named, never wrangler's default; the
// personal account is refused by id; and `wrangler whoami` must show the
// named account under the name "Void Projects" before anything acts on it.
// Adapted from void-crm's scripts/deploy/account.mjs.
import { spawnSync } from "node:child_process";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

/** The only account name a deploy script will act on. */
export const accountName = "Void Projects";

/** The Void Projects account, where production lives (ADR 0030); apps/api/wrangler.jsonc names it. */
export const voidProjectsAccountId = "49282d798162eda42b6ff7c4e2050139";

/** The owner's personal account, written down only to refuse it. */
export const personalAccountId = "321d00aeb1065d6ad440084d651c316f";

export const root = fileURLToPath(new URL("../..", import.meta.url));
const apiDir = join(root, "apps/api");

/**
 * Runs `wrangler` in apps/api with the account pinned by CLOUDFLARE_ACCOUNT_ID,
 * so it never picks one itself. `wrangler` is looked up on PATH, with this
 * checkout's node_modules/.bin last: `npm run` puts that first anyway, and a
 * test puts a fake wrangler before both.
 *
 * Returns stdout. `input` goes to wrangler's stdin and nowhere else (a secret
 * value); `inherit` shows wrangler's own output (a deploy).
 */
export function wranglerRunner({ accountId, env = process.env, spawn = spawnSync }) {
  return (args, { inherit = false, input } = {}) => {
    const result = spawn("wrangler", args, {
      cwd: apiDir,
      encoding: "utf8",
      input,
      stdio: inherit ? "inherit" : [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      env: {
        ...env,
        PATH: `${env.PATH ?? ""}${delimiter}${join(root, "node_modules/.bin")}`,
        ...(accountId ? { CLOUDFLARE_ACCOUNT_ID: accountId } : {}),
        WRANGLER_SEND_METRICS: "false",
      },
    });
    if (result.error) throw new Error(`Could not run wrangler: ${result.error.message}`);
    if (result.status !== 0) {
      let why = `${result.stderr ?? ""}${result.stdout ?? ""}`.trim();
      if (input) why = why.split(input).join("[secret]");
      throw new Error(`wrangler ${args.join(" ")} failed (exit ${result.status ?? "signal"})${why ? `:\n${why}` : "."}`);
    }
    return result.stdout ?? "";
  };
}

/** The account named by `--account-id` or CLOUDFLARE_ACCOUNT_ID, or why there is none to use. */
export function chooseAccount({ flag, env, configured }) {
  const named = (flag ?? env.CLOUDFLARE_ACCOUNT_ID ?? "").trim().toLowerCase();
  if (named === "") {
    return {
      refused: `Name the ${accountName} account: --account-id <id> or CLOUDFLARE_ACCOUNT_ID. wrangler's default account is never used, because this machine's login also sees the owner's personal account.`,
    };
  }
  if (!/^[0-9a-f]{32}$/.test(named)) return { refused: `${named} is not a Cloudflare account id (32 hex digits).` };
  if (named === personalAccountId) {
    return { refused: `${named} is the owner's personal Cloudflare account. Hallway goes only to the ${accountName} account.` };
  }
  if (configured && configured !== "set-by-deploy-setup" && configured.toLowerCase() !== named) {
    return {
      refused: `apps/api/wrangler.jsonc deploys to account ${configured}, not ${named}. Rerun \`npm run deploy:setup\` against the right one, or name the configured account.`,
    };
  }
  return { accountId: named };
}

/** The accounts `wrangler whoami --json` lists: `{ loggedIn, email, accounts: [{ id, name }] }` in wrangler 4.160. */
export function accountsIn(whoami) {
  return (Array.isArray(whoami?.accounts) ? whoami.accounts : [])
    .map((a) => ({ id: String(a.id ?? "").toLowerCase(), name: String(a.name ?? "") }))
    .filter((a) => a.id !== "");
}

/**
 * Asks wrangler who is logged in, and refuses unless the account is one the
 * login can see and its name is exactly "Void Projects". Returns the name and
 * the login's email for the caller to print.
 */
export function confirmAccount(wrangler, accountId) {
  const raw = wrangler(["whoami", "--json"]);
  let whoami;
  try {
    whoami = JSON.parse(raw.slice(Math.max(0, raw.indexOf("{"))));
  } catch {
    throw new Error(`wrangler whoami --json did not answer JSON:\n${raw}`);
  }
  const accounts = accountsIn(whoami);
  const found = accounts.find((a) => a.id === accountId);
  if (!found) {
    throw new Error(
      `This wrangler login cannot see account ${accountId}. It sees: ${
        accounts.map((a) => `${a.name} (${a.id})`).join(", ") || "none"
      }. The owner logs in (\`npx wrangler login\`); builders never do.`,
    );
  }
  if (found.name !== accountName) {
    throw new Error(`Account ${accountId} is "${found.name}", not "${accountName}". Hallway goes only to the ${accountName} account.`);
  }
  return { name: found.name, email: whoami.email ?? null };
}
