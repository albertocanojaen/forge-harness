// What finished trials cost and what came out, one JSON object in each line of a file.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { EFFORTS } from "./schema.ts";

const count = z.int().nonnegative();
const tokens = z.strictObject({ input: count, output: count, cacheRead: count, cacheWrite: count });
export type Tokens = z.infer<typeof tokens>;

const result = z.strictObject({
  at: z.iso.datetime(),
  trial: z.string(),
  /** The catalog, and if the agent had it. */
  version: z.string(),
  bare: z.boolean(),
  /** What the agent was started with, and the models that then answered. */
  model: z.string(),
  effort: z.enum(EFFORTS),
  answered: z.array(z.string()),
  /** `stopped`: over the time or the money. `error`: no model answered, which says nothing about the setup. */
  result: z.enum(["passed", "wrong", "stopped", "error"]),
  wrong: z.array(z.string()),
  /** Null when the agent did not come to the point of saying it. */
  cost: z.number().nonnegative().nullable(),
  tokens: tokens.nullable(),
  turns: count,
  /** The characters that its tools gave it. */
  output: count,
  seconds: z.number().nonnegative(),
});
export type Result = z.infer<typeof result>;

/** The last line of the output of Claude Code. */
const end = z.object({
  type: z.literal("result"),
  subtype: z.string(),
  is_error: z.boolean().default(false),
  result: z.string().default(""),
  total_cost_usd: z.number().nonnegative().nullable().default(null),
  /** Has the agents that the session started too, and `usage` does not. */
  modelUsage: z
    .record(
      z.string(),
      z.object({
        inputTokens: count,
        outputTokens: count,
        cacheReadInputTokens: count,
        cacheCreationInputTokens: count,
      }),
    )
    .default({}),
});
export type End = z.infer<typeof end>;

const toolResults = z.object({
  type: z.literal("user"),
  message: z.object({ content: z.array(z.unknown()) }),
});
const toolResult = z.object({
  type: z.literal("tool_result"),
  content: z.union([z.string(), z.array(z.object({ text: z.string().default("") }))]).default(""),
});

const linesOf = (stdout: string): unknown[] =>
  stdout.split("\n").flatMap((text) => {
    try {
      return [JSON.parse(text)];
    } catch {
      return [];
    }
  });

const said = z.object({ type: z.literal("assistant"), message: z.object({ id: z.string() }) });

/** The answers of all agents. Claude Code itself says 0 for a prompt with an agent of its own. */
export const turnsOf = (stdout: string): number =>
  new Set(linesOf(stdout).flatMap((line) => said.safeParse(line).data?.message.id ?? [])).size;

/** How many characters the tools gave the agent, and the agents that it started. */
export function outputOf(stdout: string): number {
  let sum = 0;
  for (const line of linesOf(stdout)) {
    for (const part of toolResults.safeParse(line).data?.message.content ?? []) {
      const content = toolResult.safeParse(part).data?.content ?? "";
      const texts = typeof content === "string" ? [content] : content.map((one) => one.text);
      sum += texts.join("").length;
    }
  }
  return sum;
}

/** Nothing at all is wrong too: then the limit has measured nothing. */
export function tooMuch(output: number, max: number | undefined): string[] {
  if (max === undefined) return [];
  if (output === 0) return ["no output of a tool was seen, so its limit says nothing"];
  return output > max ? [`the tools gave it ${output} characters, and ${max} is the most`] : [];
}

export function endOf(stdout: string): End | undefined {
  try {
    return end.safeParse(JSON.parse(stdout.trim().split("\n").at(-1) ?? "")).data;
  } catch {
    return undefined;
  }
}

export function tokensOf({ modelUsage }: End): Tokens | null {
  const all = Object.values(modelUsage);
  if (all.length === 0) return null;
  const sum = (name: keyof (typeof all)[number]) => all.reduce((old, one) => old + one[name], 0);
  return {
    input: sum("inputTokens"),
    output: sum("outputTokens"),
    cacheRead: sum("cacheReadInputTokens"),
    cacheWrite: sum("cacheCreationInputTokens"),
  };
}

export const addResult = (path: string, one: Result) =>
  appendFileSync(path, `${JSON.stringify(result.parse(one))}\n`);

export function readResults(path: string): Result[] {
  if (!existsSync(path)) throw new Error(`There is no ${path}. Run some trials first.`);
  return readFileSync(path, "utf8")
    .split("\n")
    .flatMap((text, index) => {
      if (text.trim() === "") return [];
      try {
        return [result.parse(JSON.parse(text))];
      } catch {
        throw new Error(`Line ${index + 1} of ${path} is no result. Correct or remove it.`);
      }
    });
}

/** The setups, the cheapest passed trial first. A cost that nobody knows counts as `max`. */
export function compare(all: Result[], max: number): string[] {
  const tried = all.filter((one) => one.result !== "error");
  const groups = Map.groupBy(
    tried,
    (one) =>
      `${one.model}, ${one.effort}, ${one.bare ? "without the harness" : `with ${one.version}`}`,
  );
  const rows = [...groups].map(([setup, ones]) => {
    const passed = ones.filter((one) => one.result === "passed").length;
    const unknown = ones.filter((one) => one.cost === null).length;
    const cost = ones.reduce((sum, one) => sum + (one.cost ?? max), 0);
    const each = passed === 0 ? Number.POSITIVE_INFINITY : cost / passed;
    const trials = ones.map(({ trial }) => trial).sort();
    return { setup, passed, unknown, cost, each, trials: trials.join(" "), of: ones.length };
  });
  rows.sort((a, b) => a.each - b.each);
  const errors = all.length - tried.length;
  return [
    ...rows.map(
      ({ setup, passed, of, each, cost, unknown }) =>
        `${setup}: ${passed} of ${of} passed, ${passed === 0 ? "so a passed one has no price" : `$${each.toFixed(3)} for each passed one`}, $${cost.toFixed(2)} in all${unknown > 0 ? ` (${unknown} did not say its cost and counts as $${max.toFixed(2)})` : ""}`,
    ),
    ...(rows.length === 0 ? ["No trial to compare."] : []),
    ...(new Set(rows.map(({ trials }) => trials)).size > 1
      ? ["These setups did not run the same trials equally often, so their numbers say little."]
      : []),
    ...(errors > 0 ? [`${errors} did not start and do not count.`] : []),
  ];
}
