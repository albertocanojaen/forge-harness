// Asks a real agent for something in normal words, and says which skill it took: node src/choose.ts [SKILL...]
// It starts Claude Code with the login of this computer, so it costs money. CI never runs it.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { type Catalog, loadCatalog } from "./load.ts";
import { render } from "./render.ts";

const MAX_USD = 0.3;
const TIMEOUT_MS = 2 * 60_000;
const AT_ONCE = 4;
/** Enough to look around before it decides, and nothing that changes a file. */
const TOOLS = "Skill,Read,Grep,Glob";
/** A normal small repo, so that a sentence has something that it can be about. */
const REPO = {
  "package.json": '{ "name": "shop", "private": true, "scripts": { "test": "node --test" } }\n',
  "README.md": "# Shop\n\nA small shop with a cart and a login.\n",
  "src/cart.js":
    "export const total = (lines) => lines.reduce((sum, one) => sum + one.cents, 0);\n",
};

/** Not committed, because some sentences are about a change. */
const CHANGE = {
  "src/cart.js": `${REPO["src/cart.js"]}export const withDiscount = (lines, percent) => total(lines) * (1 + percent / 100);\n`,
};

/** `expected` is undefined when no skill of the catalog should start. */
export type Request = { says: string; of: string; expected: string | undefined };

/** Every sentence of the catalog, or only those of some skills. */
export function requestsOf(catalog: Catalog, names: string[] = []): Request[] {
  return [...catalog.choices.values()]
    .filter(({ skill }) => names.length === 0 || names.includes(skill))
    .flatMap(({ skill, starts, not }) => [
      ...starts.map((says) => ({ says, of: skill, expected: skill })),
      ...not.map(({ says, instead }) => ({ says, of: skill, expected: instead })),
    ]);
}

type Event = {
  type?: unknown;
  subtype?: unknown;
  total_cost_usd?: unknown;
  message?: { content?: unknown };
};
function eventIn(line: string): Event | undefined {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

/** What an agent cost that came to its end, or nothing when the line is something else. */
export function endIn(line: string): { cost: number } | undefined {
  const event = eventIn(line);
  if (event?.type !== "result" || event.subtype !== "success") return undefined;
  return { cost: Number(event.total_cost_usd) || 0 };
}

/** The skill that one line of the output starts. A prompt counts as the skill of its bundle. */
export function startedIn(catalog: Catalog, line: string): string | undefined {
  const event = eventIn(line);
  const content = event?.type === "assistant" ? event.message?.content : undefined;
  for (const part of Array.isArray(content) ? content : []) {
    if (part?.type !== "tool_use" || part.name !== "Skill") continue;
    const name = String(part.input?.skill ?? part.input?.command ?? "").replace(/^\//, "");
    const bundle = catalog.harness.bundles.find(({ prompts }) => prompts.includes(name));
    return bundle?.skills[0] ?? name;
  }
  return undefined;
}

export const wordsOf = ({ says, expected }: Request, got: string | undefined): string =>
  `${got === expected ? "ok   " : "WRONG"} ${got ?? "no skill"}${got === expected ? "" : `, not ${expected ?? "any"}`}: ${says}`;

/** All bundles together, because a skill can only get in the way of one that is there. */
function makeRepo(catalog: Catalog): string {
  const put = (all: Record<string, string>) => {
    for (const [path, content] of Object.entries(all)) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), content);
    }
  };
  const folder = mkdtempSync(join(tmpdir(), "choose-"));
  const files = catalog.harness.bundles.flatMap((one) => render(catalog, one, "claude-code").files);
  put({ ...REPO, ...Object.fromEntries(files.map(({ path, content }) => [path, content])) });
  const git = (...args: string[]) => execFileSync("git", args, { cwd: folder });
  git("init", "--quiet", "--initial-branch", "main");
  git("add", "--all");
  git("-c", "user.name=try", "-c", "user.email=try@example.com", "commit", "-qm", "Start");
  put(CHANGE);
  return folder;
}

/** What came out: a skill, no skill, or an agent that did not work, which says nothing about skills. */
type Answer = { started?: string; failed?: string; cost?: number };

/** Stops the agent as soon as a skill starts, because the work itself is not the question. */
function ask(catalog: Catalog, cwd: string, says: string): Promise<Answer> {
  const args = [
    ...["-p", says, "--output-format", "stream-json", "--verbose", "--no-session-persistence"],
    ...["--max-budget-usd", String(MAX_USD), "--tools", TOOLS, "--allowedTools", TOOLS],
    ...["--setting-sources", "project", "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}'],
  ];
  return new Promise((done) => {
    const child = spawn("claude", args, {
      ...{ cwd, timeout: TIMEOUT_MS, stdio: ["ignore", "pipe", "ignore"] },
    });
    let rest = "";
    let end: { cost: number } | undefined;
    child.on("error", ({ message }) => done({ failed: message }));
    child.stdout?.on("data", (part: Buffer) => {
      const lines = (rest + part).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) {
        const started = startedIn(catalog, line);
        end ??= endIn(line);
        if (!started) continue;
        child.kill();
        return done({ started });
      }
    });
    child.on("close", () => done(end ?? { failed: "the agent did not end well" }));
  });
}

if (import.meta.main) {
  const names = process.argv.slice(2).filter((name) => name !== "--yes");
  const { catalog, problems } = loadCatalog(join(import.meta.dirname, ".."));
  if (!catalog || problems.length > 0) throw new Error(problems.join("\n"));
  const unknown = names.find((name) => !catalog.choices.has(name));
  if (unknown) throw new Error(`There is no skill "${unknown}" in choices/.`);
  const all = requestsOf(catalog, names);
  console.log(
    `${all.length} sentences, each at most $${MAX_USD.toFixed(2)}: together at most $${(all.length * MAX_USD).toFixed(2)}, and normally much less.`,
  );
  if (!process.argv.includes("--yes")) {
    const line = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await line.question("Start? (y/N) ");
    line.close();
    if (!/^y(es)?$/i.test(answer.trim())) process.exit(0);
  }
  const folder = makeRepo(catalog);
  const left = [...all];
  let right = 0;
  let spent = 0;
  const work = async () => {
    for (let one = left.shift(); one; one = left.shift()) {
      const { started, failed, cost = 0 } = await ask(catalog, folder, one.says);
      spent += cost;
      if (!failed && started === one.expected) right++;
      console.log(failed ? `ERROR ${failed}: ${one.says}` : wordsOf(one, started));
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  console.log(
    `${right} of ${all.length} right. Those without a skill cost $${spent.toFixed(2)}. Nobody says what a stopped one cost.`,
  );
  if (right < all.length) process.exitCode = 1;
}
