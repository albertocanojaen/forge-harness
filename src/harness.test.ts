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
import { ENVIRONMENTS, type Environment } from "./schema.ts";

const root = join(import.meta.dirname, "..");
const { catalog, problems } = loadCatalog(root);
let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "forge-harness-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const bundle = (name: string) => catalog.compositions.get(name) ?? expect.fail();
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
    for (const name of ["capabilities", "guidance", "compositions", "integrations", "support"]) {
      cpSync(join(root, name), join(folder, name), { recursive: true });
    }
  });
  const SKILL = "capabilities/skills/review-changes/SKILL.md";
  it.each<[string, string, (text: string) => string, string]>([
    [
      "a skill without an output contract",
      SKILL,
      (t) => t.replace("## Output", "## Result"),
      '"## Output"',
    ],
    [
      "a link to nothing",
      SKILL,
      (t) => t.replace("(output.schema.json)", "(other.json)"),
      "other.json goes to no file",
    ],
    [
      "another name",
      SKILL,
      (t) => t.replace("name: review-changes", "name: review"),
      'must be "review-changes"',
    ],
    [
      "an unknown fragment",
      SKILL,
      (t) => t.replace("fragment:evidence", "fragment:proof"),
      "no fragment for {{fragment:proof}}",
    ],
    [
      "an unknown tool",
      "capabilities/agents/reviewer.md",
      (t) => t.replace("shell]", "sudo]"),
      "reviewer.md: tools.2",
    ],
    [
      "a comma in a pattern",
      "guidance/tests.md",
      (t) => t.replace("**/*.test.*", "**/*.{ts,js}"),
      "applies_to.0",
    ],
    [
      "a secret in an address",
      "integrations/context7.yaml",
      (t) => t.replace("/mcp\n", "/mcp?key=$KEY\n"),
      "context7.yaml",
    ],
    [
      "a missing resource",
      "compositions/review.yaml",
      (t) => t.replace("[tests]", "[style]"),
      'no guidance "style"',
    ],
    [
      "an agent without its skill",
      "compositions/review.yaml",
      (t) => t.replace("skills: [review-changes]", "skills: []"),
      "needs the skill review-changes",
    ],
  ])("refuses %s", (_, path, change, message) => {
    put(path, change(read(path)));
    expect(loadCatalog(folder).problems.join("\n")).toContain(message);
  });
  it("refuses a fragment that nothing uses", () => {
    put("support/fragments/old.md", "x");
    expect(loadCatalog(folder).problems).toEqual(["support/fragments/old.md: nothing uses it"]);
  });
});

describe("packaging", () => {
  it.each(ENVIRONMENTS)("%s gets the skill with all of its files, and no open fragment", (name) => {
    const all = files(name);
    const skill = [...all.keys()].find((path) => path.endsWith("/review-changes/SKILL.md")) ?? "";
    for (const file of ["output.schema.json", "scripts/check-output.mjs"]) {
      expect(all.get(join(dirname(skill), file))).toBe(
        readFileSync(join(root, "capabilities/skills/review-changes", file), "utf8"),
      );
    }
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

  it("keeps the scope of guidance", () => {
    const [first] = catalog.guidance.get("tests")?.applies_to ?? [];
    expect(fieldsOf(files("claude-code").get(".claude/rules/tests.md")).paths[0]).toBe(first);
    const copilot = files("copilot").get(".github/instructions/tests.instructions.md");
    expect(fieldsOf(copilot).applyTo).toMatch(/^\*\*\/\*\.test\.\*,/);
    const opencode = files("opencode");
    expect(opencode.get(".opencode/guidance/tests.md")).toContain(
      "only for files like `**/*.test.*`",
    );
    expect(JSON.parse(opencode.get("opencode.json") ?? "").instructions).toEqual([
      ".opencode/guidance/tests.md",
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
    own.integrations.set("docs", {
      id: "docs",
      description: "x",
      url: "https://x.test/mcp",
      token: "DOCS_TOKEN",
    });
    own.integrations.set("db", {
      id: "db",
      description: "x",
      command: "npx -y db@1.0.0",
      env: ["DB_URL"],
    });
    const one = { ...bundle("review"), integrations: ["docs", "db"] };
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
    // The guidance is in the same file.
    expect(opencode.instructions).toHaveLength(1);
  });

  it("joins JSON without a loss", () => {
    expect(joinJson({ a: { x: 1 }, l: [1] }, { a: { y: 2 }, l: [1, 2] })).toEqual({
      ...{ a: { x: 1, y: 2 }, l: [1, 2] },
    });
  });

  it("lists every built file in the index, and nothing with a dot at the start", () => {
    const built = buildAll(catalog, "0.1.0");
    const index = JSON.parse(built.at(-1)?.content ?? "");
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
  const checked = [...catalog.skills.values()].filter(({ files }) =>
    files.some(({ path }) => path === "output.schema.json"),
  );
  it.each(checked.map(({ id }) => id))("the contract of %s holds for its examples", (id) => {
    const place = join(root, "validation", id);
    const skill = join(root, "capabilities/skills", id);
    const schema = z.fromJSONSchema(
      JSON.parse(readFileSync(join(skill, "output.schema.json"), "utf8")),
    );
    const run = (file: string) =>
      spawnSync(process.execPath, [join(skill, "scripts/check-output.mjs"), file], {
        ...{ cwd: join(place, "repo"), encoding: "utf8" },
      });
    const [good = [], bad = []] = ["good", "bad"].map((kind) =>
      readdirSync(join(place, kind)).map((name) => join(place, kind, name)),
    );
    expect(good.length).toBeGreaterThan(0);
    expect(bad.length).toBeGreaterThan(0);
    for (const file of good) {
      expect([file, run(file).stderr]).toEqual([file, ""]);
      expect(schema.safeParse(JSON.parse(readFileSync(file, "utf8"))).success).toBe(true);
    }
    for (const file of bad) expect([file, run(file).status]).toEqual([file, 1]);
    // The example in the text is what an agent copies.
    const [, example = ""] =
      /```json\n([\s\S]*?)```/.exec(catalog.skills.get(id)?.body ?? "") ?? [];
    expect(schema.safeParse(JSON.parse(example)).success).toBe(true);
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
