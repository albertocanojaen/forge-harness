// Checks a result of the skill define-design.
import { check } from "./check-schema.mjs";

const ENOUGH = 4.5;
/** What is read on what. */
const PAIRS = [
  ...["text", "quiet", "good", "warning", "bad"].flatMap((one) => [
    [one, "background"],
    [one, "surface"],
  ]),
  ["on-main", "main"],
];

const light = (color) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = Number.parseInt(color.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [low, high] = [light(a), light(b)].sort((one, other) => one - other);
  return (high + 0.05) / (low + 0.05);
};

check(({ directions, chosen, rules, problems, questions }) => {
  const names = directions.map(({ name }) => name);
  return [
    ...names
      .filter((name, i) => names.indexOf(name) !== i)
      .map((name) => `directions: "${name}" is there twice`),
    ...directions.flatMap(({ name, colors }) =>
      ["light", "dark"].flatMap((mode) =>
        PAIRS.flatMap(([text, on]) => {
          const found = contrast(colors[text][mode], colors[on][mode]);
          return found < ENOUGH
            ? [
                `${name}: "${text}" on "${on}" in ${mode} has a contrast of ${(Math.floor(found * 10) / 10).toFixed(1)}, and it needs ${ENOUGH}`,
              ]
            : [];
        }),
      ),
    ),
    ...(chosen && !names.includes(chosen) ? [`chosen: there is no direction "${chosen}"`] : []),
    ...(chosen && rules.length === 0 ? ["rules: write at least one rule"] : []),
    ...(!chosen && questions.length === 0 ? ["questions: ask which direction it is"] : []),
    ...(directions.length === 0 && problems.length === 0
      ? ["problems: say why there is no direction"]
      : []),
  ];
});
