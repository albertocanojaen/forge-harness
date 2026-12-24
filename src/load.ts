import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parse } from "yaml";
import type { z } from "zod";
import {
  agentSchema,
  type Composition,
  compositionSchema,
  guidanceSchema,
  type Integration,
  id as idSchema,
  integrationSchema,
  promptSchema,
  skillSchema,
} from "./schema.ts";

export type File = { path: string; content: string };
type Text<T> = T & { id: string; body: string };
export type Skill = Text<z.infer<typeof skillSchema>> & { files: File[] };
export type Agent = Text<z.infer<typeof agentSchema>>;
export type Guidance = Text<z.infer<typeof guidanceSchema>>;
export type Prompt = Text<z.infer<typeof promptSchema>>;
export type Catalog = {
  skills: Map<string, Skill>;
  agents: Map<string, Agent>;
  guidance: Map<string, Guidance>;
  prompts: Map<string, Prompt>;
  integrations: Map<string, Integration>;
  compositions: Map<string, Composition>;
};

const MAX_SKILL_LINES = 500;

/** Reads the sources. Gives every problem at once, with its file. */
export function loadCatalog(root: string): { catalog: Catalog; problems: string[] } {
  const problems: string[] = [];
  const list = (folder: string) =>
    existsSync(join(root, folder)) ? readdirSync(join(root, folder)).sort() : [];
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const check = <T>(path: string, schema: z.ZodType<T>, value: unknown): T | undefined => {
    const result = schema.safeParse(value);
    if (result.success) return result.data;
    for (const { path: field, message } of result.error.issues) {
      problems.push(`${path}: ${field.length > 0 ? `${field.join(".")}: ` : ""}${message}`);
    }
    return undefined;
  };
  const yaml = (path: string, text: string): unknown => {
    try {
      return parse(text);
    } catch (error) {
      problems.push(`${path}: this is not YAML: ${error instanceof Error ? error.message : error}`);
      return undefined;
    }
  };

  const used = new Set<string>();
  const fill = (path: string, text: string) =>
    text.replace(/\{\{([^{}]*)\}\}/g, (whole, name: string) => {
      const fragment = /^fragment:([a-z0-9-]+)$/.exec(name)?.[1];
      const file = `support/fragments/${fragment}.md`;
      if (!fragment || !existsSync(join(root, file))) {
        problems.push(`${path}: there is no fragment for ${whole}`);
        return whole;
      }
      used.add(`${fragment}.md`);
      return read(file).trim();
    });

  /** Markdown with fields at the top. */
  function text<T extends object>(path: string, id: string, schema: z.ZodType<T>) {
    const [, head = "", body = ""] =
      /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(read(path).replaceAll("\r\n", "\n")) ?? [];
    if (!head) problems.push(`${path}: it must start with fields between two lines "---"`);
    const fields = head ? check(path, schema, yaml(path, head)) : undefined;
    if (fields && !body.trim()) problems.push(`${path}: it has no text`);
    if (fields && "name" in fields && fields.name !== id) {
      problems.push(`${path}: "name" must be "${id}", like the file or folder`);
    }
    return fields && { ...fields, id, body: `${fill(path, body).trim()}\n` };
  }

  const all = <T>(folder: string, ending: string, make: (path: string, id: string) => T) =>
    new Map(
      list(folder).flatMap((name) => {
        const path = `${folder}/${name}`;
        const id = name.endsWith(ending) ? name.slice(0, name.length - ending.length) : "";
        if (!idSchema.safeParse(id).success) {
          problems.push(`${path}: the name must be like "my-name${ending}"`);
          return [];
        }
        const made = make(path, id);
        return made === undefined ? [] : [[id, made] as const];
      }),
    ) as Map<string, NonNullable<T>>;

  /** The files next to SKILL.md. */
  function inside(folder: string, below = ""): File[] {
    return list(posix.join(folder, below)).flatMap((name) => {
      const path = posix.join(below, name);
      const stat = lstatSync(join(root, folder, path));
      if (stat.isDirectory()) return inside(folder, path);
      if (!stat.isFile()) {
        problems.push(`${folder}/${path}: only normal files can be in a skill, and no links`);
        return [];
      }
      const content = read(`${folder}/${path}`);
      if (content.includes("\uFFFD") || content.includes("\0")) {
        problems.push(`${folder}/${path}: only text files can be in a skill`);
      }
      return path === "SKILL.md" ? [] : [{ path, content }];
    });
  }

  const skills = all("capabilities/skills", "", (folder, id): Skill | undefined => {
    const path = `${folder}/SKILL.md`;
    if (!existsSync(join(root, path))) {
      problems.push(`${folder}: it has no SKILL.md`);
      return undefined;
    }
    const found = text(path, id, skillSchema);
    if (!found) return undefined;
    const files = inside(folder);
    if (!/^## Output$/m.test(found.body)) {
      problems.push(`${path}: add a section "## Output" that says exactly what comes out`);
    }
    if (found.body.split("\n").length > MAX_SKILL_LINES) {
      problems.push(`${path}: more than ${MAX_SKILL_LINES} lines. Move parts to references/`);
    }
    for (const [, link = ""] of found.body.matchAll(/\]\((?!https?:|#)([^)\s#]+)/g)) {
      const target = posix.normalize(link);
      if (!files.some((file) => file.path === target)) {
        problems.push(`${path}: the link ${link} goes to no file of this skill`);
      }
    }
    const schema = files.find((file) => file.path === "output.schema.json");
    if (schema) {
      try {
        JSON.parse(schema.content);
      } catch {
        problems.push(`${folder}/output.schema.json: this is not JSON`);
      }
    }
    return { ...found, files };
  });
  const agents = all("capabilities/agents", ".md", (path, id) => text(path, id, agentSchema));
  const guidance = all("guidance", ".md", (path, id) => text(path, id, guidanceSchema));
  const prompts = all("support/prompts", ".md", (path, id) => text(path, id, promptSchema));
  const data =
    <T extends { id: string }>(schema: z.ZodType<T>) =>
    (path: string, id: string) => {
      const found = check(path, schema, yaml(path, read(path)));
      if (found && found.id !== id) problems.push(`${path}: "id" must be "${id}", like the file`);
      return found;
    };
  const integrations = all("integrations", ".yaml", data(integrationSchema));
  const compositions = all("compositions", ".yaml", data(compositionSchema));

  for (const name of list("support/fragments")) {
    if (!used.has(name)) problems.push(`support/fragments/${name}: nothing uses it`);
  }
  const catalog = { skills, agents, guidance, prompts, integrations, compositions };
  problems.push(...wrongLinks(catalog));
  return { catalog, problems };
}

/** What names something that is not there, or cannot work together. */
function wrongLinks(catalog: Catalog): string[] {
  const { skills, agents, prompts, compositions } = catalog;
  const problems: string[] = [];
  for (const agent of agents.values()) {
    for (const name of agent.skills) {
      if (!skills.has(name)) problems.push(`agent ${agent.id}: there is no skill ${name}`);
    }
  }
  for (const one of compositions.values()) {
    const kinds = ["skills", "agents", "guidance", "prompts", "integrations"] as const;
    for (const kind of kinds) {
      for (const name of one[kind]) {
        if (!catalog[kind].has(name)) problems.push(`composition ${one.id}: no ${kind} "${name}"`);
      }
      if (new Set(one[kind]).size < one[kind].length) {
        problems.push(`composition ${one.id}: ${kind} names something twice`);
      }
    }
    for (const name of one.optional.integrations) {
      if (!catalog.integrations.has(name)) {
        problems.push(`composition ${one.id}: no integrations "${name}"`);
      }
      if (one.integrations.includes(name)) {
        problems.push(`composition ${one.id}: "${name}" is optional and not optional`);
      }
    }
    for (const name of one.agents) {
      for (const skill of agents.get(name)?.skills ?? []) {
        if (!one.skills.includes(skill)) {
          problems.push(`composition ${one.id}: agent ${name} needs the skill ${skill}. Add it`);
        }
      }
    }
    // Claude Code has both under the same "/name", and then only one of them can be used.
    for (const name of one.prompts) {
      if (skills.has(name) && prompts.has(name)) {
        problems.push(`composition ${one.id}: a skill and a prompt have the name ${name}`);
      }
    }
    for (const name of one.conflicts) {
      if (!compositions.has(name)) problems.push(`composition ${one.id}: no composition "${name}"`);
    }
  }
  return problems;
}
