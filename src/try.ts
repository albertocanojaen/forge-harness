// Gives real tasks to a real agent, and says what came out:
//   node src/try.ts [--bare] [--model NAME] [--effort LEVEL] [--times N] [--yes] [ID...]
//   node src/try.ts --compare [ID...]
// It starts Claude Code with the login of this computer, so it costs money. CI never runs it.
// `--compare` only reads what is in the file of the results, and costs nothing.
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { type Catalog, loadCatalog } from "./load.ts";
import { agreed } from "./pay.ts";
import { claudeModel, render } from "./render.ts";
import {
  addResult,
  compare,
  endOf,
  outputOf,
  type Result,
  readResults,
  tokensOf,
  tooMuch,
} from "./results.ts";
import { EFFORTS, type Of } from "./schema.ts";

const MAX_USD = 1.5;
const TIMEOUT_MS = 8 * 60_000;
const AT_ONCE = 4;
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

export const largeFiles = ({ large }: Of<"trials">): Record<string, string> =>
  Object.fromEntries(
    Object.entries(large).map(([path, { start, line, times, end }]) => {
      const lines = Array.from({ length: times }, (_, i) => line.replaceAll("{n}", String(i + 1)));
      return [path, `${start}${lines.join("\n")}\n${end}`];
    }),
  );

function put(folder: string, files: Record<string, string>) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
}

type Setup = Pick<Result, "bare" | "model" | "effort">;
type Outcome = Omit<Result, "at" | "version" | "trial" | keyof Setup>;

/** Without the variables that would win over the model and the effort of a trial. */
function environment(): NodeJS.ProcessEnv {
  const { CLAUDE_CODE_EFFORT_LEVEL, CLAUDE_CODE_SUBAGENT_MODEL, ...env } = process.env;
  return env;
}

async function run(catalog: Catalog, one: Of<"trials">, { bare, model, effort }: Setup) {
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
  save({ ...one.files, ...largeFiles(one), ...Object.fromEntries(own) });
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
    ...["--model", model, "--effort", effort, "--max-budget-usd", String(MAX_USD)],
    ...["--permission-mode", "acceptEdits", "--allowedTools", TOOLS],
    ...["--setting-sources", "project", "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}'],
  ];
  const start = performance.now();
  const { stdout, late } = await new Promise<{ stdout: string; late: boolean }>((done) => {
    const options = { cwd: folder, timeout: TIMEOUT_MS, maxBuffer: 1 << 26, env: environment() };
    execFile("claude", args, options, (error, out) =>
      done({ stdout: out, late: error?.killed === true }),
    ).stdin?.end();
  });
  const seconds = Math.round((performance.now() - start) / 100) / 10;
  // Next to the repo, so that a person can see each step and the agent cannot.
  writeFileSync(`${folder}.jsonl`, stdout);
  const said = endOf(stdout);
  const answer = said?.result ?? "";
  const output = outputOf(stdout);
  const outcome = (result: Result["result"], wrong: string[]): Outcome & { folder: string } => ({
    ...{ folder, result, wrong, seconds, output },
    answered: Object.keys(said?.modelUsage ?? {}),
    cost: said?.total_cost_usd ?? null,
    tokens: said ? tokensOf(said) : null,
    turns: said?.num_turns ?? null,
  });
  if (late) return outcome("stopped", [`it took more than ${TIMEOUT_MS / 60_000} minutes`]);
  if (!said) return outcome("error", ["Claude Code did not start, or ended without a result"]);
  if (said.subtype !== "success" || said.is_error) {
    const why = `the agent did not end well: ${said.subtype} ${answer}`.trim();
    return outcome(Object.keys(said.modelUsage).length > 0 ? "stopped" : "error", [why]);
  }

  const wrong = [...judge(one, answer, free), ...tooMuch(output, one.max_output)];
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
  return outcome(wrong.length === 0 ? "passed" : "wrong", wrong);
}

const usd = (cost: number | null) => (cost === null ? "unknown cost" : `$${cost.toFixed(3)}`);

if (import.meta.main) {
  const root = join(import.meta.dirname, "..");
  const { values, positionals: names } = parseArgs({
    allowPositionals: true,
    options: {
      bare: { type: "boolean", default: false },
      compare: { type: "boolean", default: false },
      yes: { type: "boolean", default: false },
      model: { type: "string" },
      effort: { type: "string" },
      times: { type: "string", default: "1" },
      results: { type: "string", default: join(root, "results.jsonl") },
    },
  });
  const { catalog, problems } = loadCatalog(root);
  if (!catalog || problems.length > 0) throw new Error(problems.join("\n"));
  const unknown = names.find((name) => !catalog.trials.has(name));
  if (unknown) throw new Error(`There is no trial "${unknown}" in trials/.`);
  const chosen = (id: string) => names.length === 0 || names.includes(id);
  if (values.compare) {
    const results = readResults(values.results).filter(({ trial }) => chosen(trial));
    console.log(compare(results, MAX_USD).join("\n"));
    process.exit(0);
  }

  const model = values.model ?? claudeModel("standard");
  if (!/^[a-z0-9]/i.test(model)) throw new Error("--model needs the name of a model.");
  const effort = EFFORTS.find((one) => one === (values.effort ?? "medium"));
  if (!effort) throw new Error(`--effort needs one of ${EFFORTS.join(", ")}.`);
  const times = Number(values.times);
  if (!Number.isInteger(times) || times < 1)
    throw new Error("--times needs a whole number from 1.");
  const setup = { bare: values.bare, model, effort };
  const { version } = catalog.harness;
  const own = (given: unknown) => (given === undefined ? " (nobody chose one)" : "");
  console.log(
    `Model ${model}${own(values.model)}, effort ${effort}${own(values.effort)}, ${setup.bare ? "without the harness" : `with the harness ${version}`}.`,
  );

  const trials = [...catalog.trials.values()].filter(({ id }) => chosen(id));
  // Each trial once before any of them again, so that a stopped command leaves something to compare.
  const left = Array.from({ length: times }, () => trials).flat();
  const count = left.length;
  if (!(await agreed(count, "trial(s)", MAX_USD, values.yes))) process.exit(0);
  let passed = 0;
  let spent = 0;
  const work = async () => {
    for (let one = left.shift(); one; one = left.shift()) {
      const { folder, ...outcome } = await run(catalog, one, setup);
      const at = new Date().toISOString();
      addResult(values.results, { at, trial: one.id, version, ...setup, ...outcome });
      const { result, wrong, seconds, turns, cost, output } = outcome;
      if (result === "passed") passed++;
      spent += cost ?? 0;
      const about = `${Math.round(seconds)}s, ${turns ?? "unknown"} turns, ${output} characters from tools, ${usd(cost)}`;
      console.log(
        `${result === "passed" ? "ok   " : result.toUpperCase()} ${one.id} (${about}) ${folder}`,
      );
      for (const line of wrong) console.log(`      - ${line}`);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  console.log(
    `${passed} of ${count} passed, for $${spent.toFixed(2)}. Each one is in ${values.results}.`,
  );
  if (passed < count) process.exitCode = 1;
}
