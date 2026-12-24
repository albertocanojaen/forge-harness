import { stringify } from "yaml";
import type { Agent, Catalog, File, Guidance, Prompt, Skill } from "./load.ts";
import type { Composition, Environment, Integration, Tool } from "./schema.ts";

/** `merge` is for a JSON file that the workspace can have already: only these keys are added. */
export type Output = File & { merge?: true };
export type Bundle = {
  files: Output[];
  /** Each optional integration, with the files for all chosen ones merged one by one. */
  optional: Record<string, Output[]>;
  /** What this environment cannot do, for a person. */
  notes: string[];
};

const markdown = (fields: object, body: string) =>
  `---\n${stringify(fields, { lineWidth: 0 })}---\n\n${body}`;
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const CLAUDE_TOOLS: Record<Tool, string[]> = {
  read: ["Read"],
  search: ["Grep", "Glob"],
  edit: ["Edit", "Write"],
  shell: ["Bash"],
  web: ["WebFetch", "WebSearch"],
};
const COPILOT_TOOLS: Record<Tool, string> = {
  ...{ read: "read", search: "search", edit: "edit", shell: "execute", web: "web" },
};
const OPENCODE_TOOLS: Record<Tool, string[]> = {
  read: ["read"],
  search: ["glob", "grep"],
  edit: ["edit"],
  shell: ["shell"],
  web: ["webfetch", "websearch"],
};

/** The rules that OpenCode has itself. Without them again, "read" would open these files unasked. */
const OPENCODE_SECRETS = [
  { action: "read", resource: "*.env", effect: "ask" },
  { action: "read", resource: "*.env.*", effect: "ask" },
  { action: "read", resource: "*.env.example", effect: "allow" },
];

type Target = {
  skills: string;
  agent: (agent: Agent) => File;
  guidance: (guidance: Guidance) => Output[];
  /** Without it, the environment has no prompts. */
  prompt?: (prompt: Prompt) => File;
  integration: (integration: Integration) => Output;
};

const copilotAgent = ({ id, description, tools, body }: Agent): File => ({
  path: `.github/agents/${id}.agent.md`,
  content: markdown(
    { name: id, description, tools: tools.map((tool) => COPILOT_TOOLS[tool]) },
    body,
  ),
});
const copilotGuidance = ({ id, description, applies_to = ["**"], body }: Guidance): Output[] => [
  {
    path: `.github/instructions/${id}.instructions.md`,
    content: markdown({ description, applyTo: applies_to.join(",") }, body),
  },
];

const server = (one: Integration, variable: (name: string) => string, local: object) => {
  if ("url" in one) {
    const headers = one.token && { Authorization: `Bearer ${variable(one.token)}` };
    return { type: "http", url: one.url, ...(headers && { headers }) };
  }
  const [command, ...args] = one.command.split(" ");
  const env = Object.fromEntries(one.env.map((name) => [name, variable(name)]));
  return { ...local, command, args, ...(one.env.length > 0 && { env }) };
};

const TARGETS: Record<Environment, Target> = {
  "claude-code": {
    skills: ".claude/skills",
    agent: ({ id, description, tools, skills, body }) => ({
      path: `.claude/agents/${id}.md`,
      content: markdown(
        {
          name: id,
          description,
          tools: tools.flatMap((tool) => CLAUDE_TOOLS[tool]).join(", "),
          ...(skills.length > 0 && { skills }),
        },
        body,
      ),
    }),
    guidance: ({ id, applies_to, body }) => [
      {
        path: `.claude/rules/${id}.md`,
        content: applies_to ? markdown({ paths: applies_to }, body) : body,
      },
    ],
    prompt: ({ id, description, argument_hint, body }) => ({
      path: `.claude/commands/${id}.md`,
      content: markdown(
        { description, ...(argument_hint && { "argument-hint": argument_hint }) },
        body,
      ),
    }),
    integration: (one) => ({
      path: ".mcp.json",
      content: json({ mcpServers: { [one.id]: server(one, (name) => `\${${name}}`, {}) } }),
      merge: true,
    }),
  },
  copilot: {
    skills: ".github/skills",
    agent: copilotAgent,
    guidance: copilotGuidance,
    prompt: ({ id, description, argument_hint, body }) => ({
      path: `.github/prompts/${id}.prompt.md`,
      content: markdown(
        { description, ...(argument_hint && { "argument-hint": argument_hint }) },
        // A prompt file has named inputs, and VS Code asks for them.
        body.replaceAll("$ARGUMENTS", `\${input:arguments:${argument_hint ?? "More details"}}`),
      ),
    }),
    integration: (one) => ({
      path: ".vscode/mcp.json",
      content: json({
        servers: { [one.id]: server(one, (name) => `\${env:${name}}`, { type: "stdio" }) },
      }),
      merge: true,
    }),
  },
  "copilot-cli": {
    skills: ".github/skills",
    agent: copilotAgent,
    guidance: copilotGuidance,
    integration: (one) => ({
      path: ".github/mcp.json",
      content: json({
        mcpServers: {
          [one.id]: { ...server(one, (name) => `\${${name}}`, { type: "local" }), tools: ["*"] },
        },
      }),
      merge: true,
    }),
  },
  opencode: {
    skills: ".opencode/skills",
    agent: ({ id, description, tools, body }) => ({
      path: `.opencode/agents/${id}.md`,
      content: markdown(
        {
          description,
          mode: "subagent",
          // The last rule that fits wins.
          permissions: [
            { action: "*", resource: "*", effect: "deny" },
            ...[...tools.flatMap((tool) => OPENCODE_TOOLS[tool]), "skill"].map((action) => ({
              ...{ action, resource: "*", effect: "allow" },
            })),
            ...(tools.includes("read") ? OPENCODE_SECRETS : []),
          ],
        },
        body,
      ),
    }),
    // It cannot load guidance only for some files, so the text says for which ones it counts.
    guidance: ({ id, applies_to, body }) => {
      const path = `.opencode/guidance/${id}.md`;
      const scope = applies_to?.map((one) => `\`${one}\``).join(", ");
      return [
        { path, content: scope ? `This counts only for files like ${scope}.\n\n${body}` : body },
        {
          path: "opencode.json",
          content: json({ $schema: "https://opencode.ai/config.json", instructions: [path] }),
          merge: true,
        },
      ];
    },
    prompt: ({ id, description, body }) => ({
      path: `.opencode/commands/${id}.md`,
      content: markdown({ description }, body),
    }),
    integration: (one) => {
      const variable = (name: string) => `{env:${name}}`;
      const { url, headers } = server(one, variable, {}) as { url?: string; headers?: object };
      const entry =
        "url" in one
          ? { type: "remote", url, ...(headers && { headers }) }
          : {
              type: "local",
              command: one.command.split(" "),
              ...(one.env.length > 0 && {
                environment: Object.fromEntries(one.env.map((name) => [name, variable(name)])),
              }),
            };
      return {
        path: "opencode.json",
        content: json({
          $schema: "https://opencode.ai/config.json",
          mcp: { servers: { [one.id]: entry } },
        }),
        merge: true,
      };
    },
  },
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
/** Objects are joined, and lists get what they do not have yet. */
export function join(a: unknown, b: unknown): unknown {
  if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b.filter((one) => !a.includes(one))];
  if (!isObject(a) || !isObject(b)) return b;
  const all = { ...a };
  for (const [name, value] of Object.entries(b))
    all[name] = name in a ? join(a[name], value) : value;
  return all;
}

/** One entry for each path, with JSON for the same file put together. */
export function together(files: Output[]): Output[] {
  const all = new Map<string, Output>();
  for (const file of files) {
    const old = all.get(file.path);
    if (old && !(old.merge && file.merge)) throw new Error(`Two resources write ${file.path}`);
    const content = old
      ? json(join(JSON.parse(old.content), JSON.parse(file.content)))
      : file.content;
    all.set(file.path, { ...file, content });
  }
  return [...all.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** The files of a composition for one environment. */
export function render(catalog: Catalog, one: Composition, environment: Environment): Bundle {
  const target = TARGETS[environment];
  const get = <T>(from: Map<string, T>, names: string[]): T[] =>
    names.flatMap((name) => from.get(name) ?? []);
  const skillFiles = ({ id, description, body, files }: Skill): File[] =>
    [{ path: "SKILL.md", content: markdown({ name: id, description }, body) }, ...files].map(
      ({ path, content }) => ({ path: `${target.skills}/${id}/${path}`, content }),
    );
  const { prompt } = target;
  return {
    files: together([
      ...get(catalog.skills, one.skills).flatMap(skillFiles),
      ...get(catalog.agents, one.agents).map(target.agent),
      ...get(catalog.guidance, one.guidance).flatMap(target.guidance),
      ...(prompt ? get(catalog.prompts, one.prompts).map(prompt) : []),
      ...get(catalog.integrations, one.integrations).map(target.integration),
    ]),
    optional: Object.fromEntries(
      get(catalog.integrations, one.optional.integrations).map((integration) => [
        integration.id,
        [target.integration(integration)],
      ]),
    ),
    notes:
      !prompt && one.prompts.length > 0
        ? [
            `No prompt files, so these are left out: ${one.prompts.join(", ")}. Use the skill by its name.`,
          ]
        : [],
  };
}
