// Checks a result of the skill fix-bug. Run it from the root of the repo.
import { check } from "./check-schema.mjs";
import { readInRepo } from "./repo-files.mjs";

check(({ status, reason, cause, test, changed, checks }) => {
  const problems = [];
  if (cause) {
    const { problem } = readInRepo(cause.file);
    if (problem) problems.push(`cause: ${problem}`);
  }
  if (test) {
    const { text, problem } = readInRepo(test.file);
    if (text === undefined) problems.push(`test: ${problem}`);
    else if (!text.includes(test.name))
      problems.push(`test: ${test.file} has no test "${test.name}"`);
  }
  if (status === "not_fixed") {
    if (!reason) problems.push("reason: say why it is not fixed, and what would settle it");
    return problems;
  }
  const failed = checks.find(({ passed }) => !passed);
  const missing = [
    ...(cause ? [] : ["no cause is named"]),
    ...(test ? [] : ["no test proves it"]),
    ...(test && !test.failed_before ? ["nobody saw the test fail before"] : []),
    ...(changed.length > 0 ? [] : ["nothing was changed"]),
    ...(checks.length > 0 ? [] : ["no check ran"]),
    ...(failed ? [`"${failed.command}" failed`] : []),
  ];
  return [...problems, ...missing.map((why) => `status: ${why}, so write "not_fixed"`)];
});
