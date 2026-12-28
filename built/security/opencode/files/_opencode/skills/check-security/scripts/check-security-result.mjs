// Checks a result of the skill check-security. Run it from the root of the repo that was checked.
import { check } from "./check-schema.mjs";
import { readInRepo } from "./repo-files.mjs";

check(({ verdict, findings, dropped }) => {
  const problems = [];
  const places = new Map();
  for (const [name, all] of Object.entries({ finding: findings, dropped })) {
    for (const [i, { file, line, weakness }] of all.entries()) {
      const place = `${name} ${i + 1}`;
      const { text, problem } = readInRepo(file);
      if (text === undefined) {
        problems.push(`${place}: ${problem}`);
        continue;
      }
      const lines = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
      if (line > lines) problems.push(`${place}: ${file} has only ${lines} lines, not ${line}`);
      if (name !== "finding") continue;
      const key = `${file}:${line} ${weakness}`;
      if (places.has(key)) problems.push(`${place}: it is the same as ${places.get(key)}`);
      places.set(key, place);
    }
  }
  if (findings.length > 0 && verdict !== "vulnerable")
    problems.push('verdict: there is a finding, so write "vulnerable"');
  if (findings.length === 0 && verdict === "vulnerable")
    problems.push('verdict: there is no finding, so write "nothing_found"');
  const order = findings.map(({ severity }) => severity);
  if (order.lastIndexOf("high") > order.indexOf("medium") && order.includes("medium"))
    problems.push('findings: write those with "high" first');
  return problems;
});
