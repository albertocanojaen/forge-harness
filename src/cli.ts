import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { buildAll } from "./build.ts";
import { loadCatalog } from "./load.ts";
import { render, together } from "./render.ts";
import { ENVIRONMENTS } from "./schema.ts";

const root = join(import.meta.dirname, "..");
const folder = join(root, "built");
const [command, ...args] = process.argv.slice(2);

function fail(text: string): never {
  console.error(text);
  process.exit(1);
}

const USAGE = `Usage: node src/cli.ts build | verify | unpack BUNDLE ENVIRONMENT FOLDER [OPTIONAL...]`;
if (!["build", "verify", "unpack"].includes(command ?? "")) fail(USAGE);
/** Writes a bundle in a folder, to try it before Forge can install it. It never replaces a file. */
function unpack() {
  const [name = "", environment, target, ...chosen] = args;
  const bundle = catalog.compositions.get(name);
  const known = ENVIRONMENTS.find((one) => one === environment);
  if (!bundle || !known || !target) fail(USAGE);
  const { files, optional, notes } = render(catalog, bundle, known);
  const more = chosen.map(
    (id) => optional[id] ?? fail(`${name} has nothing optional named ${id}.`),
  );
  const all = together([...files, ...more.flat()]);
  const taken = all.filter(({ path }) => existsSync(join(target, path)));
  if (taken.length > 0) {
    fail(
      `These files exist already, so nothing was written:\n${taken.map(({ path }) => `- ${path}`).join("\n")}`,
    );
  }
  for (const { path, content } of all) {
    mkdirSync(dirname(join(target, path)), { recursive: true });
    writeFileSync(join(target, path), content, { flag: "wx" });
  }
  console.log([`Wrote ${all.length} files to ${target}.`, ...notes].join("\n"));
}

const { catalog, problems } = loadCatalog(root);
if (problems.length > 0)
  fail(`The catalog is not right:\n${problems.map((one) => `- ${one}`).join("\n")}`);
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const files = buildAll(catalog, version);

if (command === "build") {
  rmSync(folder, { recursive: true, force: true });
  for (const { path, content } of files) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
  console.log(`Wrote ${files.length} files to built/.`);
} else if (command === "unpack") {
  unpack();
} else {
  const read = (path: string) => {
    try {
      return readFileSync(join(folder, path), "utf8");
    } catch {
      return undefined;
    }
  };
  const old = files.filter(({ path, content }) => read(path) !== content).map(({ path }) => path);
  const there = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((one) => !one.isDirectory())
    .map((one) => join(one.parentPath, one.name).slice(folder.length + 1));
  const extra = there.filter((path) => !files.some((file) => file.path === path));
  if (old.length + extra.length > 0) {
    fail(
      `built/ is not up to date. Run "pnpm build" and commit it:\n${[...old, ...extra].map((one) => `- ${one}`).join("\n")}`,
    );
  }
  console.log(
    `The catalog is right: ${catalog.compositions.size} bundle(s), ${files.length} files.`,
  );
}
