import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { buildAll } from "./build.ts";
import { loadCatalog } from "./load.ts";

const root = join(import.meta.dirname, "..");
const folder = join(root, "built");
const [command] = process.argv.slice(2);

function fail(text: string): never {
  console.error(text);
  process.exit(1);
}

const USAGE = `Usage: node src/cli.ts build | verify`;
if (!["build", "verify"].includes(command ?? "")) fail(USAGE);
const { catalog, problems } = loadCatalog(root);
if (!catalog || problems.length > 0)
  fail(`The catalog is not right:\n${problems.map((one) => `- ${one}`).join("\n")}`);
const files = buildAll(catalog);

if (command === "build") {
  rmSync(folder, { recursive: true, force: true });
  for (const { path, content } of files) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
  console.log(`Wrote ${files.length} files to built/.`);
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
    `The catalog is right: ${catalog.harness.bundles.length} bundle(s), ${files.length} files.`,
  );
}
