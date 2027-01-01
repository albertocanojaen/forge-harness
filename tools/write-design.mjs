// Writes the files of a design, after check-design accepted the result:
//   node write-design.mjs result.json show PAGE.html
//   node write-design.mjs result.json save FOLDER
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const group = (start, values, text = (value) => value) =>
  Object.entries(values).map(([name, value]) => [`--${start}-${name}`, text(value)]);

/** The names are the ones that Tailwind has for such values, so an app with it can use them. */
const valuesOf = ({ colors, fonts, sizes, spacing, corners }) => [
  ...group("color", colors, ({ light, dark }) => `light-dark(${light}, ${dark})`),
  ...group("font", fonts),
  ...group("text", sizes),
  ["--spacing", spacing],
  ...group("radius", corners),
];
const linesOf = (values) => values.map(([name, value]) => `  ${name}: ${value};`).join("\n");

/** Keeps the comments and the other lines of a file that is there already. */
function tokens(values, old) {
  if (old === undefined) {
    return `/* The design of this app. A color has its value for light first, and then the one for dark. */\n:root {\n  color-scheme: light dark;\n${linesOf(values)}\n}\n`;
  }
  const missing = [];
  let text = old;
  for (const [name, value] of values) {
    const line = new RegExp(`^(\\s*${name}:)[^;]*;`, "m");
    if (line.test(text)) text = text.replace(line, (_, start) => `${start} ${value};`);
    else missing.push([name, value]);
  }
  return missing.length > 0 ? `${text.trimEnd()}\n\n:root {\n${linesOf(missing)}\n}\n` : text;
}

const plain = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const examples = () =>
  readFileSync(new URL("../assets/design-examples.html", import.meta.url), "utf8");
const page = (head, body) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Design</title>
${head}
<body style="margin: 0">
${body}
</body>
</html>
`;
/** Both next to each other, whatever the computer of the person has. */
const both = (style = "") =>
  ["light", "dark"]
    .map((mode) => `<div class="look" style='color-scheme: ${mode};${style}'>${examples()}</div>`)
    .join("\n");
const SIDES =
  "<style>.looks { display: grid; grid-template-columns: repeat(auto-fit, minmax(22rem, 1fr)) } .about { font: 1rem/1.5 system-ui; padding: 1.5rem; margin: 0 }</style>";

const [file, action, target] = process.argv.slice(2);
if (!file || !target || !["show", "save"].includes(action)) {
  console.error("Use: node write-design.mjs result.json show PAGE.html, or save FOLDER");
  process.exit(2);
}
const { directions, chosen, rules } = JSON.parse(readFileSync(file, "utf8"));
if (action === "show") {
  const all = directions.map((one) => {
    const style = valuesOf(one)
      .map(([name, value]) => `${name}:${value.replaceAll("'", '"')}`)
      .join(";");
    return `<p class="about"><strong>${plain(one.name)}</strong><br>${plain(one.why)}</p>\n<div class="looks">${both(style)}</div>`;
  });
  writeFileSync(target, page(SIDES, all.join("\n")));
  console.log(`The page is ${target}. Open it in a browser.`);
} else {
  const one = directions.find(({ name }) => name === chosen);
  if (!one) {
    console.error("Nobody chose a direction yet, so there is nothing to save.");
    process.exit(1);
  }
  mkdirSync(target, { recursive: true });
  const css = join(target, "tokens.css");
  const old = existsSync(css) ? readFileSync(css, "utf8") : undefined;
  writeFileSync(css, tokens(valuesOf(one), old));
  const link = '<link rel="stylesheet" href="tokens.css">';
  const preview = `<div class="looks">${both()}</div>`;
  writeFileSync(join(target, "preview.html"), page(`${link}\n${SIDES}`, preview));
  const words = join(target, "DESIGN.md");
  const isThere = existsSync(words);
  if (!isThere) {
    writeFileSync(
      words,
      `# Design\n\n${one.why}\n\nThe values are only in \`tokens.css\`. Open \`preview.html\` to see them.\n\n## Rules\n\n${rules.map((rule) => `- ${rule}`).join("\n")}\n`,
    );
  }
  console.log(
    `Saved ${css} and ${join(target, "preview.html")}. ${isThere ? `${words} was there already, so change it yourself.` : `Saved ${words}.`}`,
  );
}
