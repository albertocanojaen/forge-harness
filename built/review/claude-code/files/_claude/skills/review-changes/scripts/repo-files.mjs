// Reads files of the repo in which the check runs, and never one outside it.
import { readFileSync, realpathSync } from "node:fs";
import { isAbsolute, relative, sep } from "node:path";

/** Gives `text`, or `problem` when there is no such file in the repo. */
export function readInRepo(file) {
  try {
    const path = relative(realpathSync("."), realpathSync(file));
    if (path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path)) {
      return { problem: `${file} is outside the repo` };
    }
    return { text: readFileSync(file, "utf8") };
  } catch {
    return { problem: `there is no file ${file}` };
  }
}
