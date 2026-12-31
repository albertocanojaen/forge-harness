import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, matchesGlob } from "node:path";
import { parse } from "yaml";
import type { z } from "zod";
import { type Harness, harness as harnessSchema, KINDS, type Kind, type Of } from "./schema.ts";

export type File = { path: string; content: string };
export type Catalog = { [K in Kind]: Map<string, Of<K>> } & {
  harness: Harness;
  assets: Map<string, string>;
  /** The scripts of the tools, by the id of the tool. */
  scripts: Map<string, string>;
};

/** Such as {{snippet:evidence}} or {{asset:list.yml}}. */
const REFERENCE = /\{\{([^{}]*)\}\}/g;
const PLACES = { snippet: "snippets", asset: "assets", template: "templates" } as const;
export type Reference = { type: keyof typeof PLACES; name: string };
const readReference = (text: string): Reference | undefined => {
  const [, type, name = ""] = /^(snippet|asset|template):([a-z0-9][a-z0-9.-]*)$/.exec(text) ?? [];
  return type ? { type: type as Reference["type"], name } : undefined;
};
/** Puts something in the place of each reference. */
export const fill = (text: string, make: (reference: Reference) => string): string =>
  text.replace(REFERENCE, (whole, inside: string) => {
    const reference = readReference(inside);
    return reference ? make(reference) : whole;
  });

/** Reads all definitions. Gives every problem at once, with its file. */
export function loadCatalog(root: string): { catalog?: Catalog; problems: string[] } {
  const problems: string[] = [];
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  /** The normal files of a folder. */
  const list = (folder: string) =>
    (existsSync(join(root, folder)) ? readdirSync(join(root, folder)).sort() : []).filter(
      (name) => {
        if (name === ".gitkeep") return false;
        const isFile = lstatSync(join(root, folder, name)).isFile();
        if (!isFile)
          problems.push(`${folder}/${name}: only normal files can be here, and no links`);
        return isFile;
      },
    );
  function definition<T>(path: string, schema: z.ZodType<T>): T | undefined {
    let value: unknown;
    try {
      value = parse(read(path), { merge: true });
    } catch (error) {
      problems.push(`${path}: this is not YAML: ${error instanceof Error ? error.message : error}`);
      return undefined;
    }
    const result = schema.safeParse(value);
    if (result.success) return result.data;
    for (const { path: field, message } of result.error.issues) {
      problems.push(`${path}: ${field.length > 0 ? `${field.join(".")}: ` : ""}${message}`);
    }
    return undefined;
  }

  const scriptNames: string[] = [];
  function all<K extends Kind>(folder: K): Map<string, Of<K>> {
    const found = new Map<string, Of<K>>();
    for (const name of list(folder)) {
      const path = `${folder}/${name}`;
      if (!name.endsWith(".yml")) {
        // Only a tool has another file, which is its script.
        if (folder === "tools") scriptNames.push(name);
        else problems.push(`${path}: a definition is a file that ends with .yml`);
        continue;
      }
      const one = definition(path, KINDS[folder] as unknown as z.ZodType<Of<K>>);
      if (!one) continue;
      const id = "id" in one ? one.id : one.skill;
      const field = "id" in one ? "id" : "skill";
      if (`${id}.yml` !== name) problems.push(`${path}: "${field}" must be the name of the file`);
      found.set(id, one);
    }
    return found;
  }

  const harness = existsSync(join(root, "harness.yml"))
    ? definition("harness.yml", harnessSchema)
    : void problems.push("harness.yml: it is missing");
  const kinds = {
    agents: all("agents"),
    mcps: all("mcps"),
    prompts: all("prompts"),
    rules: all("rules"),
    skills: all("skills"),
    snippets: all("snippets"),
    templates: all("templates"),
    tests: all("tests"),
    tools: all("tools"),
    trials: all("trials"),
    choices: all("choices"),
    projects: all("projects"),
  };
  const textOf = (path: string) => {
    const content = read(path);
    if (/[\uFFFD\0]/.test(content)) problems.push(`${path}: only text files can be here`);
    return content;
  };
  const assets = new Map(list("assets").map((name) => [name, textOf(`assets/${name}`)]));
  const scripts = new Map<string, string>();
  for (const { id, file } of kinds.tools.values()) {
    if (scriptNames.includes(file)) scripts.set(id, textOf(`tools/${file}`));
    else problems.push(`tools/${id}.yml: there is no file tools/${file}`);
  }
  for (const name of scriptNames) {
    if (![...kinds.tools.values()].some(({ file }) => file === name)) {
      problems.push(`tools/${name}: no definition names it`);
    }
  }
  if (!harness) return { problems };
  const catalog: Catalog = { harness, ...kinds, assets, scripts };
  problems.push(
    ...wrongReferences(catalog),
    ...wrongBundles(catalog),
    ...tooLong(catalog),
    ...wrongFit(catalog),
  );
  return { catalog, problems };
}

/** All that is named must exist, and all that exists must be named. */
function wrongReferences(catalog: Catalog): string[] {
  const problems: string[] = [];
  const used = new Set<string>();
  const use = (
    place: string,
    folder: "snippets" | "assets" | "templates" | "tools",
    name: string,
  ) => {
    used.add(`${folder}/${name}`);
    if (!catalog[folder].has(name)) problems.push(`${place}: there is no "${name}" in ${folder}/`);
  };
  const { agents, prompts, rules, snippets, skills } = catalog;
  const texts: [place: string, text: string][] = [
    ...[...agents.values()].map((one): [string, string] => [
      `agents/${one.id}.yml`,
      one.instructions,
    ]),
    ...[...prompts.values()].map((one): [string, string] => [`prompts/${one.id}.yml`, one.text]),
    ...[...rules.values()].map((one): [string, string] => [
      `rules/${one.id}.yml`,
      one.rules.join("\n"),
    ]),
    ...[...snippets.values()].map((one): [string, string] => [`snippets/${one.id}.yml`, one.text]),
    ...[...skills.values()].map((one): [string, string] => [
      `skills/${one.id}.yml`,
      [...one.input, ...one.rules, ...one.steps, ...one.output.rules].join("\n"),
    ]),
  ];
  for (const [place, text] of texts) {
    for (const [whole, inside = ""] of text.matchAll(REFERENCE)) {
      const reference = readReference(inside);
      if (!reference) {
        problems.push(`${place}: ${whole} must be a snippet, an asset or a template`);
      } else if (place.startsWith("snippets/")) {
        problems.push(`${place}: a snippet cannot use ${whole}`);
      } else if (!place.startsWith("skills/") && reference.type !== "snippet") {
        problems.push(`${place}: only a skill can use ${whole}`);
      } else use(place, PLACES[reference.type], reference.name);
    }
  }
  for (const { id, output } of catalog.skills.values()) {
    use(`skills/${id}.yml`, "tools", output.check);
    if (!catalog.tests.has(id))
      problems.push(`skills/${id}.yml: write its cases in tests/${id}.yml`);
    if (!catalog.choices.has(id))
      problems.push(`skills/${id}.yml: write the sentences that start it in choices/${id}.yml`);
  }
  const said = new Map<string, string>();
  for (const { skill, starts, not } of catalog.choices.values()) {
    const place = `choices/${skill}.yml`;
    if (!skills.has(skill)) problems.push(`${place}: there is no skill "${skill}"`);
    for (const { says, instead } of not) {
      if (instead === skill) problems.push(`${place}: "${says}" cannot start the same skill`);
      else if (instead && !skills.has(instead))
        problems.push(`${place}: there is no skill "${instead}"`);
    }
    for (const says of [...starts, ...not.map((one) => one.says)]) {
      const words = says.toLowerCase();
      const other = said.get(words);
      if (other) problems.push(`${place}: "${says}" is also in ${other}`);
      said.set(words, place);
    }
  }
  for (const { id, uses } of catalog.tools.values()) {
    for (const name of uses) {
      use(`tools/${id}.yml`, "tools", name);
      if (catalog.tools.get(name)?.uses.length) {
        problems.push(`tools/${id}.yml: "${name}" uses other tools itself. Name them here instead`);
      }
    }
  }
  for (const { id, skills } of catalog.agents.values()) {
    for (const name of skills) {
      if (!catalog.skills.has(name)) problems.push(`agents/${id}.yml: there is no skill "${name}"`);
    }
  }
  for (const name of catalog.tests.keys()) {
    if (!catalog.skills.has(name)) problems.push(`tests/${name}.yml: there is no skill "${name}"`);
  }
  for (const { id, bundle } of catalog.trials.values()) {
    if (!catalog.harness.bundles.some((one) => one.id === bundle))
      problems.push(`trials/${id}.yml: there is no bundle "${bundle}"`);
  }
  for (const folder of ["snippets", "assets", "templates", "tools"] as const) {
    for (const name of catalog[folder].keys()) {
      if (!used.has(`${folder}/${name}`)) problems.push(`${folder}/${name}: nothing uses it`);
    }
  }
  return problems;
}

/** What a bundle names must be there and work together. */
function wrongBundles(catalog: Catalog): string[] {
  const problems: string[] = [];
  const { bundles } = catalog.harness;
  const names = bundles.map(({ id }) => id);
  for (const [i, one] of bundles.entries()) {
    const wrong = (text: string) => problems.push(`harness.yml, ${one.id}: ${text}`);
    if (names.indexOf(one.id) !== i) wrong("another bundle has this id");
    for (const kind of ["skills", "agents", "rules", "prompts", "mcps"] as const) {
      for (const name of one[kind]) {
        if (!catalog[kind].has(name)) wrong(`there is no "${name}" in ${kind}/`);
      }
      if (new Set(one[kind]).size < one[kind].length) wrong(`${kind} names something twice`);
    }
    for (const name of one.optional.mcps) {
      if (!catalog.mcps.has(name)) wrong(`there is no "${name}" in mcps/`);
      if (one.mcps.includes(name)) wrong(`"${name}" is optional and not optional`);
    }
    for (const name of one.agents) {
      for (const skill of catalog.agents.get(name)?.skills ?? []) {
        if (!one.skills.includes(skill))
          wrong(`the agent ${name} needs the skill ${skill}. Add it`);
      }
    }
    for (const name of one.prompts) {
      const agent = catalog.prompts.get(name)?.agent;
      if (agent && !one.agents.includes(agent))
        wrong(`the prompt ${name} needs the agent ${agent}. Add it`);
    }
    // Claude Code has both under the same "/name", and then only one of them can be used.
    for (const name of one.prompts) {
      if (one.skills.includes(name)) wrong(`a skill and a prompt have the name ${name}`);
    }
    for (const name of one.conflicts)
      if (!names.includes(name)) wrong(`there is no bundle "${name}"`);
  }
  return problems;
}

/** In characters. A session pays for this text in every answer, also when it does not use the bundle. */
export const MAX_ALWAYS = 2500;

/** The descriptions, and all rules, because OpenCode loads those for some files always too. */
function tooLong(catalog: Catalog): string[] {
  const { bundles } = catalog.harness;
  return bundles.flatMap((one) => {
    const texts = [
      ...(["skills", "agents", "prompts"] as const).flatMap((kind) =>
        one[kind].map((name) => name + (catalog[kind].get(name)?.description ?? "")),
      ),
      ...one.rules.flatMap((name) => catalog.rules.get(name)?.rules ?? []),
    ];
    const long = fill(
      texts.join("\n"),
      ({ name }) => catalog.snippets.get(name)?.text ?? "",
    ).length;
    if (long <= MAX_ALWAYS) return [];
    return `harness.yml, ${one.id}: ${long} characters are always loaded, and ${MAX_ALWAYS} is the most. Shorten its rules or descriptions`;
  });
}

/** The bundles for a part of the stack must count for a real project, with the same MCP servers. */
function wrongFit(catalog: Catalog): string[] {
  const problems: string[] = [];
  const projects = [...catalog.projects.values()];
  const files = projects.flatMap((one) => one.files);
  for (const { id, skills, prompts, rules, packages } of catalog.harness.bundles) {
    if (skills.length + prompts.length > 0) continue;
    if (packages.length === 0)
      problems.push(`harness.yml, ${id}: name the packages that it is for`);
    const patterns = rules.flatMap((name) => catalog.rules.get(name)?.applies_to ?? []);
    if (!files.some((file) => patterns.some((one) => matchesGlob(file, one))))
      problems.push(`harness.yml, ${id}: its rules count for no file of projects/`);
  }
  for (const { id, mcps } of projects) {
    for (const [name, token] of Object.entries(mcps)) {
      const ours = catalog.mcps.get(name);
      const variable = ours && "token" in ours ? ours.token : undefined;
      if (!ours) problems.push(`projects/${id}.yml: there is no "${name}" in mcps/`);
      else if ((variable ?? null) !== token)
        problems.push(
          `projects/${id}.yml: ${name} needs ${token ?? "no variable"} there, and ${variable ?? "none"} in mcps/${name}.yml`,
        );
    }
  }
  return problems;
}
