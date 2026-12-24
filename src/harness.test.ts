import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { z } from "zod";
import { buildAll } from "./build.ts";
import { loadCatalog } from "./load.ts";
import { join as joinJson, render } from "./render.ts";
import { ENVIRONMENTS, type Environment, KINDS } from "./schema.ts";

const root = join(import.meta.dirname, "..");
const loaded = loadCatalog(root);
const { problems } = loaded;
const catalog = loaded.catalog ?? expect.fail(problems.join("\n"));
let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "forge-harness-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const bundle = (name: string) =>
  catalog.harness.bundles.find(({ id }) => id === name) ?? expect.fail();
const review = (environment: Environment) => render(catalog, bundle("review"), environment);
const files = (environment: Environment) =>
  new Map(review(environment).files.map(({ path, content }) => [path, content]));
const fieldsOf = (text = "") => parse(text.split("---\n")[1] ?? "");

it("the catalog has no problem", () => expect(problems).toEqual([]));

describe("structure", () => {
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  };
  const read = (path: string) => readFileSync(join(folder, path), "utf8");
  beforeEach(() => {
    for (const name of ["harness.yml", "assets", ...Object.keys(KINDS)]) {
      cpSync(join(root, name), join(folder, name), { recursive: true });
    }
  });
  const SKILL = "skills/review-changes.yml";
  const wrong: [string, string, string, string, string][] = [
    ["a skill without a contract", SKILL, "output:", "result:", "output: "],
    ["an unknown field", SKILL, "title:", "tittle:", "tittle"],
    ["another id", SKILL, "id: review-changes", "id: review", '"id" must be the name of the file'],
    ["another kind", SKILL, "kind: skill", "kind: agent", "kind: "],
    ["an unknown snippet", SKILL, "snippet:evidence", "snippet:proof", 'no "proof" in snippets/'],
    [
      "an unknown asset",
      SKILL,
      "asset:review-questions",
      "asset:other",
      'no "other.yml" in assets/',
    ],
    [
      "an unknown reference",
      SKILL,
      "asset:",
      "image:",
      "must be a snippet, an asset or a template",
    ],
    ["an unknown check", SKILL, "check: check-review", "check: other", 'no "other" in tools/'],
    ["an unknown ability", "agents/reviewer.yml", "shell]", "sudo]", "can.2"],
    [
      "a tool without its script",
      "tools/check-review.yml",
      "check-review.mjs",
      "x.mjs",
      "no file tools/x.mjs",
    ],
    ["a comma in a pattern", "rules/tests.yml", "**/*.test.*", "**/*.{ts,js}", "applies_to.0"],
    [
      "a secret in an address",
      "mcps/context7.yml",
      "com/mcp",
      "com/mcp?key=$KEY",
      "mcps/context7.yml",
    ],
    [
      "only valid cases",
      "tests/review-changes.yml",
      "valid: false",
      "valid: true",
      "one invalid case",
    ],
    ["a missing resource", "harness.yml", "[tests]", "[style]", 'no "style" in rules/'],
    [
      "an agent without its skill",
      "harness.yml",
      "skills: [review-changes]",
      "skills: []",
      "needs the skill",
    ],
    ["text that is not YAML", "rules/tests.yml", "rules:", "rules: [", "this is not YAML"],
  ];
  it.each(wrong)("refuses %s", (_, path, from, to, message) => {
    expect(read(path)).toContain(from);
    put(path, read(path).replaceAll(from, to));
    expect(loadCatalog(folder).problems.join("\n")).toContain(message);
  });
  it("refuses what nothing uses, and files that are not definitions", () => {
    put("assets/old.txt", "x");
    put("tools/old.sh", "x");
    put("rules/old.md", "x");
    expect(loadCatalog(folder).problems.sort()).toEqual([
      "assets/old.txt: nothing uses it",
      "rules/old.md: a definition is a file that ends with .yml",
      "tools/old.sh: no definition names it",
    ]);
  });
});

describe("packaging", () => {
  it.each(ENVIRONMENTS)("%s gets the skill with all of its files, and no open fragment", (name) => {
    const all = files(name);
    const skill = [...all.keys()].find((path) => path.endsWith("/review-changes/SKILL.md")) ?? "";
    const inside = (file: string) => all.get(join(dirname(skill), file)) ?? "";
    expect(JSON.parse(inside("output.schema.json"))).toMatchObject({ type: "object" });
    expect(inside("scripts/check-review.mjs")).toBe(
      readFileSync(join(root, "tools/check-review.mjs"), "utf8"),
    );
    // Every link in the text goes to a file.
    const links = [...inside("SKILL.md").matchAll(/\]\(([^)]+)\)/g)].map(([, link = ""]) => link);
    expect(links).toContain("templates/review-report.md");
    expect(links).toContain("assets/review-questions.yml");
    for (const link of links) expect([link, inside(link) !== ""]).toEqual([link, true]);
    expect(Object.keys(fieldsOf(all.get(skill)))).toEqual(["name", "description"]);
    expect([...all.values()].join()).not.toContain("{{");
  });

  it("gives each environment the tools of the agent in its own words", () => {
    expect(fieldsOf(files("claude-code").get(".claude/agents/reviewer.md"))).toMatchObject({
      tools: "Read, Grep, Glob, Bash",
      skills: ["review-changes"],
    });
    for (const name of ["copilot", "copilot-cli"] as const) {
      const agent = files(name).get(".github/agents/reviewer.agent.md");
      expect(fieldsOf(agent).tools).toEqual(["read", "search", "execute"]);
    }
    const { permissions, mode } = fieldsOf(files("opencode").get(".opencode/agents/reviewer.md"));
    expect(mode).toBe("subagent");
    expect(permissions[0]).toEqual({ action: "*", resource: "*", effect: "deny" });
    expect(permissions.slice(1, 6).map(({ action }: { action: string }) => action)).toEqual([
      ...["read", "glob", "grep", "shell", "skill"],
    ]);
    // After "read" for all files, because the last rule wins.
    expect(permissions.slice(6)).toMatchObject([
      { resource: "*.env", effect: "ask" },
      { resource: "*.env.*", effect: "ask" },
      { resource: "*.env.example", effect: "allow" },
    ]);
  });

  it("keeps the scope of a rule", () => {
    const [first] = catalog.rules.get("tests")?.applies_to ?? [];
    expect(fieldsOf(files("claude-code").get(".claude/rules/tests.md")).paths[0]).toBe(first);
    const copilot = files("copilot").get(".github/instructions/tests.instructions.md");
    expect(fieldsOf(copilot).applyTo).toMatch(/^\*\*\/\*\.test\.\*,/);
    const opencode = files("opencode");
    expect(opencode.get(".opencode/rules/tests.md")).toContain("only for files like `**/*.test.*`");
    expect(JSON.parse(opencode.get("opencode.json") ?? "").instructions).toEqual([
      ".opencode/rules/tests.md",
    ]);
  });

  it("writes the arguments of a prompt as each environment reads them", () => {
    expect(files("claude-code").get(".claude/commands/review.md")).toContain("$ARGUMENTS");
    expect(files("opencode").get(".opencode/commands/review.md")).toContain("$ARGUMENTS");
    const copilot = files("copilot").get(".github/prompts/review.prompt.md");
    expect(copilot).toContain("${input:arguments:");
    expect(copilot).not.toContain("$ARGUMENTS");
    expect(review("copilot-cli").notes).toEqual([expect.stringContaining("left out: review")]);
  });

  it("names a secret only as a variable, in the format of each environment", () => {
    const own = structuredClone(catalog);
    own.mcps.set("docs", {
      kind: "mcp",
      id: "docs",
      description: "x",
      url: "https://x.test/mcp",
      token: "DOCS_TOKEN",
    });
    own.mcps.set("db", {
      kind: "mcp",
      id: "db",
      description: "x",
      command: "npx -y db@1.0.0",
      env: ["DB_URL"],
    });
    const one = { ...bundle("review"), mcps: ["docs", "db"] };
    const mcp = (name: Environment, path: string) =>
      JSON.parse(render(own, one, name).files.find((file) => file.path === path)?.content ?? "");
    expect(mcp("claude-code", ".mcp.json").mcpServers).toEqual({
      docs: {
        type: "http",
        url: "https://x.test/mcp",
        headers: { Authorization: "Bearer ${DOCS_TOKEN}" },
      },
      db: { command: "npx", args: ["-y", "db@1.0.0"], env: { DB_URL: "${DB_URL}" } },
    });
    expect(mcp("copilot", ".vscode/mcp.json").servers.db).toEqual({
      ...{ type: "stdio", command: "npx", args: ["-y", "db@1.0.0"] },
      env: { DB_URL: "${env:DB_URL}" },
    });
    expect(mcp("copilot-cli", ".github/mcp.json").mcpServers.db).toMatchObject({
      type: "local",
      tools: ["*"],
    });
    const opencode = mcp("opencode", "opencode.json");
    expect(opencode.mcp.servers).toEqual({
      docs: {
        type: "remote",
        url: "https://x.test/mcp",
        headers: { Authorization: "Bearer {env:DOCS_TOKEN}" },
      },
      db: {
        type: "local",
        command: ["npx", "-y", "db@1.0.0"],
        environment: { DB_URL: "{env:DB_URL}" },
      },
    });
    // The rules are in the same file.
    expect(opencode.instructions).toHaveLength(1);
  });

  it("joins JSON without a loss", () => {
    expect(joinJson({ a: { x: 1 }, l: [1] }, { a: { y: 2 }, l: [1, 2] })).toEqual({
      ...{ a: { x: 1, y: 2 }, l: [1, 2] },
    });
  });

  it("lists every built file in the index, and nothing with a dot at the start", () => {
    const built = buildAll(catalog);
    const index = parse(built.at(-1)?.content ?? "");
    const listed = index.bundles.flatMap(({ environments }: { environments: object }) =>
      Object.values(environments).flatMap(({ files, optional }) =>
        [files, ...optional.map((one: { files: unknown }) => one.files)].flat(),
      ),
    );
    expect(listed.map(({ source }: { source: string }) => source).sort()).toEqual(
      built
        .slice(0, -1)
        .map(({ path }) => path)
        .sort(),
    );
    expect(built.some(({ path }) => /(^|\/)\./.test(path))).toBe(false);
  });
});

describe("behavior", () => {
  const all = [...catalog.tests.values()].flatMap(({ skill, files, cases }) =>
    cases.map((one) => ({ ...one, skill, files })),
  );
  it.each(all)("$skill, $name: valid is $valid", ({ skill, files, valid, output }) => {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), content);
    }
    const { output: contract } = catalog.skills.get(skill) ?? expect.fail();
    const { file, runs_with } = catalog.tools.get(contract.check) ?? expect.fail();
    const result = spawnSync(runs_with, [join(root, "tools", file)], {
      ...{ cwd: folder, encoding: "utf8", input: JSON.stringify(output) },
    });
    expect([result.status, result.stderr !== ""]).toEqual(valid ? [0, false] : [1, true]);
    if (valid) expect(z.fromJSONSchema(contract.schema).safeParse(output).success).toBe(true);
  });
  it.each([...catalog.skills.values()])("the example of $id fits its contract", ({ output }) => {
    expect(z.fromJSONSchema(output.schema).safeParse(output.example).success).toBe(true);
  });

  it("unpack writes a bundle, and never replaces a file", () => {
    const unpack = (...more: string[]) =>
      spawnSync(process.execPath, ["src/cli.ts", "unpack", "review", "opencode", folder, ...more], {
        ...{ cwd: root, encoding: "utf8" },
      });
    expect(unpack("nothing").status).toBe(1);
    expect(readdirSync(folder)).toEqual([]);
    expect(unpack("context7").stderr).toBe("");
    const config = JSON.parse(readFileSync(join(folder, "opencode.json"), "utf8"));
    expect(Object.keys(config)).toEqual(["$schema", "instructions", "mcp"]);
    writeFileSync(join(folder, "opencode.json"), "mine");
    rmSync(join(folder, ".opencode"), { recursive: true });
    expect(unpack().stderr).toContain("nothing was written:\n- opencode.json");
    expect(existsSync(join(folder, ".opencode"))).toBe(false);
  });
});
