import { createHash } from "node:crypto";
import { stringify } from "yaml";
import type { Catalog, File } from "./load.ts";
import { type Output, render } from "./render.ts";
import { ENVIRONMENTS, type Mcp } from "./schema.ts";

/** Changes when Forge must read the index in another way. */
const FORMAT = 1;
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const variablesOf = (one: Mcp) => ("url" in one ? (one.token ? [one.token] : []) : one.env);

/** Without dots at the start, so that an agent that works on this repo does not load the bundles. */
const stored = (path: string) => path.replace(/(^|\/)\./g, "$1_");

/** All of `built/`: the files of each bundle and environment, and the index that Forge reads. */
export function buildAll(catalog: Catalog): File[] {
  const built: File[] = [];
  const bundles = catalog.harness.bundles.map((one) => ({
    id: one.id,
    step: one.step,
    description: one.description,
    conflicts: one.conflicts,
    ...(one.packages.length > 0 && { packages: one.packages }),
    environments: Object.fromEntries(
      ENVIRONMENTS.map((environment) => {
        const { files, optional, levels, agents, notes } = render(catalog, one, environment);
        const save = (folder: string, outputs: Output[]) =>
          outputs.map(({ path, content, merge }) => {
            const source = `${one.id}/${environment}/${folder}/${stored(path)}`;
            built.push({ path: source, content });
            return { path, source, sha256: sha256(content), ...(merge && { merge }) };
          });
        return [
          environment,
          {
            files: save("files", files),
            optional: Object.entries(optional).map(([id, outputs]) => ({
              id,
              files: save(`optional/${id}`, outputs),
            })),
            // A Forge that knows no levels does not read this, and installs `files`.
            ...(Object.keys(levels).length > 0 && {
              levels: Object.fromEntries(
                Object.entries(levels).map(([level, all]) => [level, save(`levels/${level}`, all)]),
              ),
              agents,
            }),
            notes,
          },
        ];
      }),
    ),
    mcps: [...one.mcps, ...one.optional.mcps].flatMap((id) => {
      const found = catalog.mcps.get(id);
      return found ? [{ id, description: found.description, variables: variablesOf(found) }] : [];
    }),
  }));
  const index = { format: FORMAT, version: catalog.harness.version, bundles };
  return [
    ...built,
    {
      path: "index.yml",
      content: stringify(index, { lineWidth: 0, aliasDuplicateObjects: false }),
    },
  ];
}
