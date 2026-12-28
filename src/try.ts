// Gives real tasks to a real agent, and says what came out: node src/try.ts [--bare] [ID...]
// It starts Claude Code with the login of this computer, so it costs money. CI never runs it.
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type Catalog, loadCatalog } from "./load.ts";
import { render } from "./render.ts";
import type { Of } from "./schema.ts";

const MAX_USD = "1.5";
const TIMEOUT_MS = 8 * 60_000;
const TOOLS =
  "Read,Grep,Glob,Edit,Write,Skill,Agent,Bash(npm *),Bash(node *),Bash(git *),Bash(ls *),Bash(cat *),Bash(mktemp *)";

/** The last JSON object of a text, which can also be in a code block. */
export function jsonIn(text: string): Record<string, unknown> | undefined {
  const end = text.lastIndexOf("}");
  for (let start = text.indexOf("{"); start !== -1; start = text.indexOf("{", start + 1)) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {}
  }
  return undefined;
}

/** What is wrong with an answer. Without a skill there is no JSON, so only the words count. */
export function judge(one: Of<"trials">, answer: string, free: boolean): string[] {
  const result = jsonIn(answer);
  return [
    ...(free || result ? [] : ["it gave no JSON"]),
    ...(free ? [] : Object.entries(one.is))
      .filter(([name, value]) => !isDeepStrictEqual(result?.[name], value))
      .map(([name, value]) => `"${name}" is ${JSON.stringify(result?.[name])}, not "${value}"`),
    ...one.finds
      .filter((source) => !new RegExp(source, "i").test(answer))
      .map((source) => `it does not say /${source}/`),
    ...one.avoids
      .filter((source) => new RegExp(source, "i").test(answer))
      .map((source) => `it says /${source}/`),
  ];
}

function put(folder: string, files: Record<string, string>) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
}

async function run(catalog: Catalog, one: Of<"trials">, bare: boolean) {
  const folder = mkdtempSync(join(tmpdir(), `try-${one.id}-`));
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=try", "-c", "user.email=try@example.com", ...args], {
      cwd: folder,
    });
  const save = (files: Record<string, string>) => {
    put(folder, files);
    git("add", "--all");
    git("commit", "--quiet", "--message", "Change");
  };
  const bundle = catalog.harness.bundles.find(({ id }) => id === one.bundle);
  if (!bundle) throw new Error(`There is no bundle ${one.bundle}.`);
  const files = render(catalog, bundle, "claude-code").files;
  git("init", "--quiet", "--initial-branch", "main");
  const own = bare ? [] : files.map(({ path, content }) => [path, content]);
  save({ ...one.files, ...Object.fromEntries(own) });
  git("switch", "--quiet", "--create", "change");
  if (one.change) save(one.change);

  // Without a skill, a bundle has no result in JSON.
  const free = bare || bundle.skills.length === 0;
  const end = free
    ? ""
    : "\n\nNobody can answer questions now. End with the JSON of the result, as the skill describes it, and nothing after it.";
  const prompt = `${bare ? one.prompt.replace(/^\/\S+ /, "") : one.prompt}${end}`;
  const args = [
    ...["-p", prompt, "--output-format", "stream-json", "--verbose", "--no-session-persistence"],
    ...["--max-budget-usd", MAX_USD, "--permission-mode", "acceptEdits", "--allowedTools", TOOLS],
    ...["--setting-sources", "project", "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}'],
  ];
  const stdout = await new Promise<string>((done) => {
    const options = { cwd: folder, timeout: TIMEOUT_MS, maxBuffer: 1 << 26 };
    execFile("claude", args, options, (_error, out) => done(out)).stdin?.end();
  });
  // Next to the repo, so that a person can see each step and the agent cannot.
  writeFileSync(`${folder}.jsonl`, stdout);
  const said = jsonIn(stdout.trim().split("\n").at(-1) ?? "") ?? {};
  const answer = typeof said.result === "string" ? said.result : "";
  if (said.subtype !== "success") return { said, folder, wrong: ["the agent did not end well"] };

  const wrong = judge(one, answer, free);
  const skill = catalog.skills.get(bundle.skills[0] ?? "");
  const tool = catalog.tools.get(skill?.output.check ?? "");
  if (!bare && skill && tool) {
    const script = `.claude/skills/${skill.id}/scripts/${tool.file}`;
    const input = JSON.stringify(jsonIn(answer) ?? null);
    const { status, stderr } = spawnSync("node", [script], { cwd: folder, input });
    if (status !== 0) wrong.push(String(stderr).trim());
  }
  for (const [path, patterns] of Object.entries(one.leaves)) {
    const text = existsSync(join(folder, path)) ? readFileSync(join(folder, path), "utf8") : "";
    for (const source of patterns.filter((source) => !new RegExp(source, "i").test(text)))
      wrong.push(`${path} does not have /${source}/`);
  }
  if (Object.keys(one.proof).length > 0) {
    put(folder, one.proof);
    const tests = spawnSync("node", ["--test", ...Object.keys(one.proof)], { cwd: folder });
    if (tests.status !== 0) wrong.push("the hidden tests failed");
  }
  return { said, folder, wrong };
}

if (import.meta.main) {
  const names = process.argv.slice(2).filter((name) => name !== "--bare");
  const bare = process.argv.includes("--bare");
  const { catalog, problems } = loadCatalog(join(import.meta.dirname, ".."));
  if (!catalog || problems.length > 0) throw new Error(problems.join("\n"));
  const unknown = names.find((name) => !catalog.trials.has(name));
  if (unknown) throw new Error(`There is no trial "${unknown}" in trials/.`);
  const all = [...catalog.trials.values()].filter(
    ({ id }) => names.length === 0 || names.includes(id),
  );
  console.log(`${all.length} trial(s) ${bare ? "without" : "with"} the harness, at the same time.`);
  await Promise.all(
    all.map(async (one) => {
      const { said, folder, wrong } = await run(catalog, one, bare);
      const about = `${Math.round(Number(said.duration_ms) / 1000)}s, ${said.num_turns} turns, $${Number(said.total_cost_usd).toFixed(2)}`;
      console.log(`${wrong.length === 0 ? "ok   " : "WRONG"} ${one.id} (${about}) ${folder}`);
      for (const line of wrong) console.log(`      - ${line}`);
      if (wrong.length > 0) process.exitCode = 1;
    }),
  );
}
