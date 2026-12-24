// Checks a result of the skill review-changes: its format, and that each finding is at a real place.
// Run it from the root of the repo that was reviewed. It needs only Node, and changes nothing.
import { readFileSync, realpathSync } from "node:fs";
import { isAbsolute, relative, sep } from "node:path";

const problems = [];
const isText = (value) => typeof value === "string" && value.trim() !== "";
const keysOf = (value, names, place) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    problems.push(`${place} must be an object`);
    return false;
  }
  for (const name of names) if (!(name in value)) problems.push(`${place}: "${name}" is missing`);
  for (const name of Object.keys(value)) {
    if (!names.includes(name)) problems.push(`${place}: remove "${name}"`);
  }
  return true;
};

/** Says why a finding is not at a line of a file in the repo. */
function wrongPlace({ file, line }) {
  let text;
  try {
    const path = relative(realpathSync("."), realpathSync(file));
    if (path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path)) {
      return `${file} is outside the repo`;
    }
    text = readFileSync(file, "utf8");
  } catch {
    return `there is no file ${file}. For a deleted file, name the place that still needs it`;
  }
  const lines = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
  return line > lines ? `${file} has only ${lines} lines, not ${line}` : undefined;
}

let result;
try {
  result = JSON.parse(readFileSync(process.argv[2] ?? 0, "utf8"));
} catch (error) {
  console.error(`The result cannot be read: ${error.message}`);
  process.exit(1);
}

if (keysOf(result, ["verdict", "summary", "findings", "not_checked"], "result")) {
  const { verdict, summary, findings, not_checked: notChecked } = result;
  if (!["approve", "changes"].includes(verdict)) {
    problems.push('verdict: write "approve" or "changes"');
  }
  if (!isText(summary)) problems.push("summary: write a text");
  if (!Array.isArray(notChecked) || !notChecked.every(isText)) {
    problems.push("not_checked: write a list of texts, which can be empty");
  }
  if (!Array.isArray(findings)) problems.push("findings: write a list, which can be empty");
  else {
    const names = ["severity", "file", "line", "problem", "evidence", "fix"];
    findings.forEach((finding, i) => {
      const place = `finding ${i + 1}`;
      if (!keysOf(finding, names, place)) return;
      if (!["blocking", "suggestion"].includes(finding.severity)) {
        problems.push(`${place}, severity: write "blocking" or "suggestion"`);
      }
      for (const name of ["file", "problem", "evidence", "fix"]) {
        if (!isText(finding[name])) problems.push(`${place}, ${name}: write a text`);
      }
      const isLine = Number.isInteger(finding.line) && finding.line > 0;
      if (!isLine) problems.push(`${place}, line: write the number of a line`);
      if (isLine && isText(finding.file)) {
        const wrong = wrongPlace(finding);
        if (wrong) problems.push(`${place}: ${wrong}`);
      }
    });
    const blocking = findings.some((finding) => finding?.severity === "blocking");
    if (blocking && verdict === "approve")
      problems.push('verdict: a finding is blocking, so write "changes"');
    if (!blocking && verdict === "changes")
      problems.push('verdict: no finding is blocking, so write "approve"');
  }
}
if (problems.length > 0) {
  console.error(`The result is not right:\n${problems.map((one) => `- ${one}`).join("\n")}`);
  process.exit(1);
}
console.log("The result is right.");
