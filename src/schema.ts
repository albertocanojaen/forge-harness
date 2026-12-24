import { z } from "zod";

export const ENVIRONMENTS = ["claude-code", "copilot", "copilot-cli", "opencode"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

const line = z
  .string()
  .trim()
  .min(1)
  .max(1024)
  .regex(/^[^\r\n]*$/, "write it on one line");
export const id = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'use small letters, digits and "-"');
/** Copilot separates patterns with a comma, so a pattern cannot have one, also not in braces. */
const glob = z
  .string()
  .regex(/^[^\s,{}!][^\s,{}]*$/, "write one pattern, without , { } and spaces");

export const skillSchema = z.strictObject({ name: id, description: line });

/** One word for what each environment names in another way. */
export const TOOLS = ["read", "search", "edit", "shell", "web"] as const;
export type Tool = (typeof TOOLS)[number];
export const agentSchema = z.strictObject({
  name: id,
  description: line,
  tools: z.array(z.enum(TOOLS)).min(1),
  skills: z.array(id).default([]),
});

export const guidanceSchema = z.strictObject({
  description: line,
  /** Without it, the guidance always counts. */
  applies_to: z.array(glob).min(1).optional(),
});

export const promptSchema = z.strictObject({ description: line, argument_hint: line.optional() });

/** Only the name of a secret. A person has its value on their own computer. */
const variable = z
  .string()
  .regex(/^[A-Z][A-Z0-9_]*$/, "write the name of a variable, such as API_TOKEN");
/** The same format as the MCP servers in the templates of Forge. */
export const integrationSchema = z.union([
  z.strictObject({
    id,
    description: line,
    url: z.url({ protocol: /^https$/ }).regex(/^[^\s"$@{}]+$/, "write an address without a secret"),
    token: variable.optional(),
  }),
  z.strictObject({
    id,
    description: line,
    /** Starts without a shell. Name an exact version. */
    command: line.regex(/^[\w@./:=+-]+( [\w@./:=+-]+)*$/, "use plain words, without quotes"),
    env: z.array(variable).default([]),
  }),
]);
export type Integration = z.infer<typeof integrationSchema>;

const ids = z.array(id).default([]);
export const compositionSchema = z.strictObject({
  id,
  /** The step of the work that it is for. */
  step: line,
  description: line,
  skills: ids,
  agents: ids,
  guidance: ids,
  prompts: ids,
  integrations: ids,
  optional: z.strictObject({ integrations: ids }).default({ integrations: [] }),
  conflicts: ids,
});
export type Composition = z.infer<typeof compositionSchema>;
