import { stringify } from "yaml";
import { type Catalog, type File, fill } from "./load.ts";
import {
  type Ability,
  type Bundle,
  type Environment,
  LEVELS,
  type Level,
  type Mcp,
  type Of,
  type Setup,
} from "./schema.ts";

/** A resource with its text ready, so that a target only decides where it goes and with which fields. */
type Ready<T> = T & { body: string };
/** With `setup` for a level, and without it for the model and the effort of the session. */
type Agent = Ready<Of<"agents">> & { setup?: Setup };
type Rule = Ready<Of<"rules">>;
type Prompt = Ready<Of<"prompts">>;

/** `merge` is for a JSON file that the workspace can have already: only these keys are added. */
export type Output = File & { merge?: true };
export type Rendered = {
  files: Output[];
  /** The files of each optional MCP server. */
  optional: Record<string, Output[]>;
  /** The files that a level has instead of those with the same path in `files`. */
  levels: Partial<Record<Level, File[]>>;
  /** What each level gives an agent, in the words of this environment. Only for people to read. */
  agents: { id: string; levels: Partial<Record<Level, { model: string; effort: string }>> }[];
  /** What this environment cannot do, for a person. */
  notes: string[];
};

const markdown = (fields: object, body: string) =>
  `---\n${stringify(fields, { lineWidth: 0 })}---\n\n${body}`;
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** The only place with names of models. */
const MODELS: Record<Setup["model"], { claude: string; copilot: string[]; opencode: string }> = {
  // Claude Code takes the newest one of the name. Copilot takes the first one that a person can use.
  small: {
    claude: "haiku",
    copilot: ["claude-haiku-5.5", "claude-haiku-4.5"],
    opencode: "anthropic/claude-haiku-5-5",
  },
  standard: {
    claude: "sonnet",
    copilot: ["claude-sonnet-5.6", "claude-sonnet-5.5"],
    opencode: "anthropic/claude-sonnet-5-6",
  },
  strong: {
    claude: "opus",
    copilot: ["claude-opus-5.6", "claude-opus-5.5"],
    opencode: "anthropic/claude-opus-5-6",
  },
};

/** The name that Claude Code has for a size. */
export const claudeModel = (size: Setup["model"]): string => MODELS[size].claude;

const CLAUDE: Record<Ability, string[]> = {
  read: ["Read"],
  search: ["Grep", "Glob"],
  edit: ["Edit", "Write"],
  shell: ["Bash"],
  web: ["WebFetch", "WebSearch"],
};
const COPILOT: Record<Ability, string> = {
  ...{ read: "read", search: "search", edit: "edit", shell: "execute", web: "web" },
};
const OPENCODE: Record<Ability, string[]> = {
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
  model: (name: (typeof MODELS)[Setup["model"]]) => string;
  agent: (agent: Agent) => File;
  rule: (rule: Rule) => Output[];
  /** It cannot start a prompt in a session of its own, so its files are the same without an agent. */
  oneSession?: true;
  /** What a person must know before they choose a level. */
  levelNote?: string;
  /** Without it, the environment has no prompts. */
  prompt?: (prompt: Prompt) => File;
  mcp: (mcp: Mcp) => Output;
};

const copilotAgent = ({ id, description, can, setup, body }: Agent): File => ({
  path: `.github/agents/${id}.agent.md`,
  content: markdown(
    {
      name: id,
      description,
      ...(setup && { model: MODELS[setup.model].copilot, "reasoning-effort": setup.effort }),
      tools: can.map((one) => COPILOT[one]),
    },
    body,
  ),
});
const copilotRule = ({ id, description, applies_to = ["**"], body }: Rule): Output[] => [
  {
    path: `.github/instructions/${id}.instructions.md`,
    content: markdown({ description, applyTo: applies_to.join(",") }, body),
  },
];

const server = (one: Mcp, variable: (name: string) => string, local: object) => {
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
    model: ({ claude }) => claude,
    agent: ({ id, description, can, skills, setup, body }) => ({
      path: `.claude/agents/${id}.md`,
      content: markdown(
        {
          name: id,
          description,
          ...(setup && { model: MODELS[setup.model].claude, effort: setup.effort }),
          tools: can.flatMap((one) => CLAUDE[one]).join(", "),
          ...(skills.length > 0 && { skills }),
        },
        body,
      ),
    }),
    rule: ({ id, applies_to, body }) => [
      {
        path: `.claude/rules/${id}.md`,
        content: applies_to ? markdown({ paths: applies_to }, body) : body,
      },
    ],
    prompt: ({ id, description, argument_hint, agent, body }) => ({
      path: `.claude/commands/${id}.md`,
      content: markdown(
        {
          description,
          ...(argument_hint && { "argument-hint": argument_hint }),
          // Not in the background, where it has fewer tools.
          ...(agent && { context: "fork", agent, background: false }),
        },
        body,
      ),
    }),
    mcp: (one) => ({
      path: ".mcp.json",
      content: json({ mcpServers: { [one.id]: server(one, (name) => `\${${name}}`, {}) } }),
      merge: true,
    }),
  },
  copilot: {
    skills: ".github/skills",
    model: ({ copilot }) => copilot.join(", or "),
    oneSession: true,
    agent: copilotAgent,
    rule: copilotRule,
    prompt: ({ id, description, argument_hint, body }) => ({
      path: `.github/prompts/${id}.prompt.md`,
      content: markdown(
        { description, ...(argument_hint && { "argument-hint": argument_hint }) },
        // A prompt file has named inputs, and VS Code asks for them.
        body.replaceAll("$ARGUMENTS", `\${input:arguments:${argument_hint ?? "More details"}}`),
      ),
    }),
    mcp: (one) => ({
      path: ".vscode/mcp.json",
      content: json({
        servers: { [one.id]: server(one, (name) => `\${env:${name}}`, { type: "stdio" }) },
      }),
      merge: true,
    }),
  },
  "copilot-cli": {
    skills: ".github/skills",
    model: ({ copilot }) => copilot.join(", or "),
    oneSession: true,
    agent: copilotAgent,
    rule: copilotRule,
    mcp: (one) => ({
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
    model: ({ opencode }) => opencode,
    levelNote:
      "With a cost level, its agents use models of Anthropic, so OpenCode needs that provider. Without a level they use the model of your session.",
    agent: ({ id, description, can, setup, body }) => ({
      path: `.opencode/agents/${id}.md`,
      content: markdown(
        {
          description,
          mode: "subagent",
          ...(setup && { model: `${MODELS[setup.model].opencode}#${setup.effort}` }),
          // The last rule that fits wins.
          permissions: [
            { action: "*", resource: "*", effect: "deny" },
            ...[...can.flatMap((one) => OPENCODE[one]), "skill"].map((action) => ({
              ...{ action, resource: "*", effect: "allow" },
            })),
            ...(can.includes("read") ? OPENCODE_SECRETS : []),
          ],
        },
        body,
      ),
    }),
    // It cannot load a rule only for some files, so the text says for which ones it counts.
    rule: ({ id, applies_to, body }) => {
      const path = `.opencode/rules/${id}.md`;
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
    prompt: ({ id, description, agent, body }) => ({
      path: `.opencode/commands/${id}.md`,
      content: markdown({ description, ...(agent && { agent, subagent: true }) }, body),
    }),
    mcp: (one) => {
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
function together(files: Output[]): Output[] {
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

const bullets = (all: string[]) => all.map((one) => `- ${one.trim()}`).join("\n");

/** The folder of a skill: its text, and the assets, templates and tool that it names. */
function skillFiles(catalog: Catalog, one: Of<"skills">): File[] {
  const { id, title, description, input, rules, steps, output } = one;
  const tool = catalog.tools.get(output.check);
  if (!tool) throw new Error(`There is no tool ${output.check}`);
  const files = new Map<string, string>([
    ["output.schema.json", json({ title: `Result of ${id}`, ...output.schema })],
    ...[tool.id, ...tool.uses].map((name): [string, string] => [
      `scripts/${catalog.tools.get(name)?.file}`,
      catalog.scripts.get(name) ?? "",
    ]),
  ]);
  const ready = (text: string) =>
    fill(text, ({ type, name }) => {
      if (type === "snippet") return catalog.snippets.get(name)?.text.trim() ?? "";
      const template = type === "template" ? catalog.templates.get(name) : undefined;
      const path = template ? `templates/${template.file}` : `assets/${name}`;
      files.set(path, template ? template.content : (catalog.assets.get(name) ?? ""));
      return `[${path}](${path})`;
    });
  const all = (texts: string[]) => bullets(texts.map(ready));
  const body = [
    `# ${title}`,
    `## Input\n\n${all(input)}`,
    ...(rules.length > 0 ? [`## Rules\n\n${all(rules)}`] : []),
    `## Steps\n\n${steps.map((step, i) => `${i + 1}. ${ready(step).trim()}`).join("\n")}`,
    "## Output\n\nOne JSON object, as in [output.schema.json](output.schema.json):",
    `\`\`\`json\n${json(output.example)}\`\`\``,
    ...(output.rules.length > 0 ? [all(output.rules)] : []),
    `Make a new folder with \`mktemp -d\`, because another run can work at the same time, and write it there to \`result.json\`, not in the repo. Then check it from the root of the repo. The check says what is wrong, so do not read the script or the schema first. It is in the folder of this skill:`,
    `\`\`\`sh\n${tool.runs_with} <folder of this skill>/scripts/${tool.file} <new folder>/result.json\n\`\`\``,
  ].join("\n\n");
  return [
    { path: "SKILL.md", content: markdown({ name: id, description }, `${body}\n`) },
    ...[...files].map(([path, content]) => ({ path, content })),
  ];
}

/** The files of a bundle for one environment. */
export function render(catalog: Catalog, one: Bundle, environment: Environment): Rendered {
  const target = TARGETS[environment];
  const { prompt } = target;
  const get = <T>(from: Map<string, T>, names: string[]): T[] =>
    names.flatMap((name) => from.get(name) ?? []);
  const ready = (text: string) =>
    `${fill(text, ({ name }) => catalog.snippets.get(name)?.text.trim() ?? "").trim()}\n`;
  const agents = get(catalog.agents, one.agents).map((agent) => ({
    ...{ ...agent, body: ready(agent.instructions) },
  }));
  const own = get(catalog.prompts, one.prompts).flatMap(({ agent }) => agent ?? []);
  return {
    files: together([
      ...get(catalog.skills, one.skills).flatMap((skill) =>
        skillFiles(catalog, skill).map(({ path, content }) => ({
          path: `${target.skills}/${skill.id}/${path}`,
          content,
        })),
      ),
      ...agents.map((agent) => target.agent(agent)),
      ...get(catalog.rules, one.rules).flatMap((rule) =>
        target.rule({ ...rule, body: ready(`# ${rule.title}\n\n${bullets(rule.rules)}`) }),
      ),
      ...(prompt
        ? get(catalog.prompts, one.prompts).map((each) =>
            prompt({ ...each, body: ready(each.text) }),
          )
        : []),
      ...get(catalog.mcps, one.mcps).map(target.mcp),
    ]),
    optional: Object.fromEntries(
      get(catalog.mcps, one.optional.mcps).map((mcp) => [mcp.id, [target.mcp(mcp)]]),
    ),
    levels:
      agents.length === 0
        ? {}
        : Object.fromEntries(
            LEVELS.map((level) => [
              level,
              agents.map((agent) => target.agent({ ...agent, setup: agent.levels[level] })),
            ]),
          ),
    agents: agents.map(({ id, levels }) => ({
      id,
      levels: Object.fromEntries(
        LEVELS.map((level) => {
          const { model, effort } = levels[level];
          return [level, { model: target.model(MODELS[model]), effort }];
        }),
      ),
    })),
    notes: [
      ...(!prompt && one.prompts.length > 0
        ? ["It has no prompt files. Ask for a skill by its name instead."]
        : []),
      ...(target.oneSession && own.length > 0
        ? [
            `The work stays in your session. For one of its own, ask that the agent ${own.map((name) => `"${name}"`).join(" or ")} does it.`,
          ]
        : []),
      ...(target.levelNote && agents.length > 0 ? [target.levelNote] : []),
    ],
  };
}
