import { z } from "zod";

export const ENVIRONMENTS = ["claude-code", "copilot", "copilot-cli", "opencode"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

const text = z.string().trim().min(1, "write a text");
const line = text.max(1024).regex(/^[^\r\n]*$/, "write it on one line");
export const id = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'use small letters, digits and "-"');
const fileName = z
  .string()
  .regex(/^[a-z0-9][a-z0-9.-]*$/, "write the name of a file, without a folder");
/** Copilot separates patterns with a comma, so a pattern cannot have one, also not in braces. */
const glob = z
  .string()
  .regex(/^[^\s,{}!][^\s,{}]*$/, "write one pattern, without , { } and spaces");
const ids = z.array(id).default([]);
/** What every definition starts with. */
const head = <K extends string>(kind: K) => ({ kind: z.literal(kind), id, description: line });

export const skill = z.strictObject({
  ...head("skill"),
  title: line,
  input: z.array(text).min(1),
  rules: z.array(text).default([]),
  steps: z.array(text).min(1),
  /** The contract: exactly what comes out. */
  output: z.strictObject({
    schema: z.record(z.string(), z.unknown()),
    example: z.unknown(),
    rules: z.array(text).default([]),
    /** The tool that checks a result. */
    check: id,
  }),
});

/** One word for what each environment names in another way. */
export const ABILITIES = ["read", "search", "edit", "shell", "web"] as const;
export type Ability = (typeof ABILITIES)[number];

/** What a person chooses for all agents: how much the work may cost. */
export const LEVELS = ["economy", "balanced", "thorough"] as const;
export type Level = (typeof LEVELS)[number];
/** Sizes, because each environment names its models in another way. The names are in `render.ts`. */
export const MODELS = ["small", "standard", "strong"] as const;
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
const setup = z.strictObject({ model: z.enum(MODELS), effort: z.enum(EFFORTS) });
export type Setup = z.infer<typeof setup>;
export const agent = z.strictObject({
  ...head("agent"),
  can: z.array(z.enum(ABILITIES)).min(1),
  skills: ids,
  /** Without a level, the agent has the model and the effort of the session. */
  levels: z.record(z.enum(LEVELS), setup),
  instructions: text,
});

export const rule = z.strictObject({
  ...head("rule"),
  title: line,
  /** Without it, the rule counts for all files. */
  applies_to: z.array(glob).min(1).optional(),
  rules: z.array(text).min(1),
});

export const prompt = z.strictObject({
  ...head("prompt"),
  argument_hint: line.optional(),
  /** Does the work in a session of its own, where the environment can do that. */
  agent: id.optional(),
  text,
});
export const snippet = z.strictObject({ ...head("snippet"), text });
export const template = z.strictObject({ ...head("template"), file: fileName, content: text });
export const tool = z.strictObject({
  ...head("tool"),
  /** The script next to the definition. */
  file: fileName,
  runs_with: z.enum(["node", "bash"]),
  /** Other tools whose files this one needs next to it. */
  uses: ids,
});

/** Only the name of a secret. A person has its value on their own computer. */
const variable = z
  .string()
  .regex(/^[A-Z][A-Z0-9_]*$/, "write the name of a variable, such as API_TOKEN");
const mcpUrl = z.strictObject({
  ...head("mcp"),
  url: z.url({ protocol: /^https$/ }).regex(/^[^\s"$@{}]+$/, "write an address without a secret"),
  token: variable.optional(),
});
const mcpCommand = z.strictObject({
  ...head("mcp"),
  /** Starts without a shell. Name an exact version. */
  command: line.regex(/^[\w@./:=+-]+( [\w@./:=+-]+)*$/, "use plain words, without quotes"),
  env: z.array(variable).default([]),
});
export const mcp = z.union(
  [mcpUrl, mcpCommand],
  'write "kind", "id", "description", and "url" with maybe "token", or "command" with maybe "env"',
);

export const test = z.strictObject({
  kind: z.literal("test"),
  skill: id,
  files: z
    .record(
      z.string().regex(/^(?!\/)(?!.*\.\.)[\w./-]+$/, "write a path inside the repo"),
      z.string(),
    )
    .default({}),
  cases: z
    .array(
      z.discriminatedUnion("valid", [
        z.strictObject({ name: line, valid: z.literal(true), output: z.unknown() }),
        /** `says` is a part of what the check must answer, so that it fails for the right reason. */
        z.strictObject({ name: line, valid: z.literal(false), says: line, output: z.unknown() }),
      ]),
    )
    .refine((all) => all.some(({ valid }) => valid) && all.some(({ valid }) => !valid), {
      error: "write at least one valid and one invalid case",
    }),
});

/** Sentences of people, to see if an agent takes the right skill. `pnpm choose` asks a real one. */
export const choice = z.strictObject({
  kind: z.literal("choice"),
  skill: id,
  starts: z.array(line).min(3, "write at least three sentences"),
  /** What sounds like it and is something else. Without `instead`, no skill should start. */
  not: z
    .array(z.strictObject({ says: line, instead: id.optional() }))
    .min(2, "write at least two sentences"),
});

/** A project that people really have, to see that the catalog fits it. An agent never gets this. */
export const project = z.strictObject({
  ...head("project"),
  /** The MCP servers that it can have already, each with the variable of its token. */
  mcps: z.record(id, variable.nullable()).default({}),
  files: z
    .array(z.string().regex(/^(?!\/)(?!.*\.\.)[\w./-]+$/, "write a path inside the repo"))
    .min(1),
});

const path = z.string().regex(/^(?!\/)(?!.*\.\.)[\w./-]+$/, "write a path inside the repo");
const filesOf = z.record(path, z.string());
const pattern = z.string().refine((source) => {
  try {
    return new RegExp(source, "i") instanceof RegExp;
  } catch {
    return false;
  }
}, "write a regular expression");
/** A task for a real agent. `pnpm try` runs it, and it costs money, so CI only reads it. */
export const trial = z.strictObject({
  ...head("trial"),
  bundle: id,
  prompt: text,
  /** The repo in which the agent works, and what a branch changed there. */
  files: filesOf,
  change: filesOf.optional(),
  /** Files that are too long to write down: `line` comes `times` times, with its number for {n}. */
  large: z
    .record(
      path,
      z.strictObject({
        ...{ start: z.string(), line: z.string(), end: z.string() },
        times: z.int().positive().max(10_000),
      }),
    )
    .default({}),
  /** Fields that the result must have. */
  is: z.record(z.string(), z.unknown()).default({}),
  /** What the answer must say, and what not. */
  finds: z.array(pattern).default([]),
  avoids: z.array(pattern).default([]),
  /** What files must have when the agent is done. */
  leaves: z.record(path, z.array(pattern).min(1)).default({}),
  /** Tests that the agent never sees. They run with "node --test" when it is done. */
  proof: filesOf.default({}),
  /** The most characters that all tools together may give the agent. */
  max_output: z.int().positive().optional(),
});

const bundle = z.strictObject({
  id,
  /** The step of the work that it is for. */
  step: line,
  description: line,
  skills: ids,
  agents: ids,
  rules: ids,
  prompts: ids,
  mcps: ids,
  optional: z.strictObject({ mcps: ids }).default({ mcps: [] }),
  conflicts: ids,
  /** The npm packages that this bundle is for. Forge shows it first in a repo that has one. */
  packages: z.array(z.string().regex(/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/)).default([]),
});
export const harness = z.strictObject({
  kind: z.literal("harness"),
  name: id,
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "write a version such as 1.0.0"),
  bundles: z.array(bundle).min(1),
});

/** The folders with definitions. `assets/` has any files, so it has no schema. */
export const KINDS = {
  ...{ agents: agent, mcps: mcp, prompts: prompt, rules: rule, skills: skill },
  ...{ snippets: snippet, templates: template, tests: test, tools: tool, trials: trial },
  ...{ choices: choice, projects: project },
};
export type Kind = keyof typeof KINDS;
export type Of<K extends Kind> = z.infer<(typeof KINDS)[K]>;
export type Mcp = z.infer<typeof mcp>;
export type Bundle = z.infer<typeof bundle>;
export type Harness = z.infer<typeof harness>;
