// Checks a result of the skill review-changes. Run it from the root of the repo that was reviewed.
import { check } from "./check-schema.mjs";
import { readInRepo } from "./repo-files.mjs";

check(({ verdict, findings }) => {
  const problems = findings.flatMap(({ file, line }, i) => {
    const { text, problem } = readInRepo(file);
    if (text === undefined) {
      return [
        `finding ${i + 1}: ${problem}. For a deleted file, name the place that still needs it`,
      ];
    }
    const lines = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
    return line > lines ? [`finding ${i + 1}: ${file} has only ${lines} lines, not ${line}`] : [];
  });
  const blocking = findings.some(({ severity }) => severity === "blocking");
  if (blocking && verdict === "approve")
    problems.push('verdict: a finding is blocking, so write "changes"');
  if (!blocking && verdict === "changes")
    problems.push('verdict: no finding is blocking, so write "approve"');
  return problems;
});
