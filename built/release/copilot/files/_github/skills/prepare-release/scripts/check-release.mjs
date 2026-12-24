// Checks a result of the skill prepare-release. Run it from the root of the repo.
import { check } from "./check-schema.mjs";
import { readInRepo } from "./repo-files.mjs";

const NAMES = ["tests", "staging", "backup"];
check(({ verdict, from, to, checks, migrations, blockers }) => {
  const problems = NAMES.flatMap((name) => {
    const count = checks.filter((one) => one.name === name).length;
    return count === 1 ? [] : [`checks: "${name}" must be there once, not ${count} times`];
  });
  if (from === to) problems.push('"from" and "to" are the same commit, so nothing is released');
  if (checks.some(({ name, status }) => name === "tests" && status === "not_needed"))
    problems.push('checks: "tests" are always needed');
  for (const { file } of migrations) {
    const { problem } = readInRepo(file);
    if (problem) problems.push(`migrations: ${problem}`);
  }
  if (verdict === "not_ready") {
    if (blockers.length === 0) problems.push("blockers: say what must happen before it is ready");
    return problems;
  }
  const stops = [
    ...(blockers.length > 0 ? ["something is in blockers"] : []),
    ...checks
      .filter(({ status }) => status === "failed")
      .map(({ name }) => `the check "${name}" failed`),
    ...migrations
      .filter(({ old_version_works }) => !old_version_works)
      .map(({ file }) => `the old version does not work after ${file}`),
  ];
  return [...problems, ...stops.map((why) => `verdict: ${why}, so write "not_ready"`)];
});
