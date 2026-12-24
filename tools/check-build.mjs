// Checks a result of the skill build-story. Run it from the root of the repo.
import { check } from "./check-schema.mjs";
import { readInRepo } from "./repo-files.mjs";

check(({ criteria, checks }) => {
  const ids = criteria.map(({ id }) => id);
  const problems = ids
    .filter((id, i) => ids.indexOf(id) !== i)
    .map((id) => `${id}: it is there twice`);
  for (const { id, status, tests, reason } of criteria) {
    if (status === "proven" && tests.length === 0)
      problems.push(`${id}: name the test that proves it`);
    if (status === "not_proven" && !reason)
      problems.push(`${id}: say in "reason" why it is not proven`);
    for (const { file, name } of tests) {
      const { text, problem } = readInRepo(file);
      if (text === undefined) problems.push(`${id}: ${problem}`);
      else if (!text.includes(name)) problems.push(`${id}: ${file} has no test "${name}"`);
      // "AC1" is not in "AC10".
      if (!new RegExp(`(?<![A-Za-z0-9])${id}(?![A-Za-z0-9])`).test(name)) {
        problems.push(`${id}: put the id in the name of the test "${name}"`);
      }
    }
  }
  const failed = checks.filter(({ passed }) => !passed).map(({ command }) => command);
  if (failed.length > 0 && criteria.every(({ status }) => status === "proven")) {
    problems.push(
      `checks: "${failed[0]}" failed, so a criterion cannot be sure. Solve it, or say which one is not proven`,
    );
  }
  return problems;
});
