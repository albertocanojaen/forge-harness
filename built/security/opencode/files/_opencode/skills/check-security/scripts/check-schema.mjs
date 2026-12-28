// Checks a result against the output.schema.json of its skill. It needs only Node, and changes nothing.
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const typeOf = (value) =>
  value === null
    ? "null"
    : Array.isArray(value)
      ? "array"
      : Number.isInteger(value)
        ? "integer"
        : typeof value;

/** The part of JSON Schema that the skills use. A test checks that they use nothing else. */
function problemsIn(value, schema, place) {
  if (schema.enum) {
    return schema.enum.includes(value) ? [] : [`${place}: write one of ${schema.enum.join(", ")}`];
  }
  const type = typeOf(value);
  if (type !== schema.type)
    return [`${place}: this must be of the type ${schema.type}, not ${type}`];
  const problems = [];
  if (type === "string") {
    if (value.trim().length < (schema.minLength ?? 0)) problems.push(`${place}: write a text`);
    if (schema.pattern && !new RegExp(schema.pattern, "u").test(value)) {
      problems.push(`${place}: this does not have the form ${schema.pattern}`);
    }
  }
  if (type === "integer" && value < (schema.minimum ?? value)) {
    problems.push(`${place}: write at least ${schema.minimum}`);
  }
  if (type === "array") {
    if (value.length < (schema.minItems ?? 0))
      problems.push(`${place}: write at least ${schema.minItems}`);
    if (value.length > (schema.maxItems ?? value.length)) {
      problems.push(`${place}: write at most ${schema.maxItems}`);
    }
    value.forEach((item, i) => {
      problems.push(...problemsIn(item, schema.items, `${place} ${i + 1}`));
    });
  }
  if (type === "object") {
    const known = schema.properties;
    for (const name of schema.required ?? []) {
      if (!Object.hasOwn(value, name)) problems.push(`${place}: "${name}" is missing`);
    }
    for (const [name, item] of Object.entries(value)) {
      if (Object.hasOwn(known, name))
        problems.push(...problemsIn(item, known[name], `${place}, ${name}`));
      else problems.push(`${place}: remove "${name}"`);
    }
  }
  return problems;
}

/** Reads the file that the command names, or the input, and ends the program. `rules` gives more problems. */
export function check(rules = () => []) {
  let result;
  try {
    result = JSON.parse(readFileSync(process.argv[2] ?? 0, "utf8"));
  } catch (error) {
    console.error(`The result cannot be read: ${error.message}`);
    process.exit(1);
  }
  const schema = JSON.parse(
    readFileSync(new URL("../output.schema.json", import.meta.url), "utf8"),
  );
  const wrong = problemsIn(result, schema, "result");
  // The rules can trust the form.
  const problems = wrong.length > 0 ? wrong : rules(result);
  if (problems.length > 0) {
    console.error(`The result is not right:\n${problems.map((one) => `- ${one}`).join("\n")}`);
    process.exit(1);
  }
  console.log("The result is right.");
}

if (realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) check();
