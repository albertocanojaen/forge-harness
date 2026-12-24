// Checks a result of the skill plan-sprint. Forge checks the same again when it reads the plan.
import { check } from "./check-schema.mjs";

/** Would hide a part of the story, or start another section of the issue. */
const HIDDEN = /<!--|^\s*(#|```|~~~)/m;
check(({ stories }) => {
  const before = new Set();
  return stories.flatMap(({ key, needs = [], ...story }) => {
    const problems = needs
      .filter((need) => !before.has(need))
      .map((need) => `${key}, needs: no earlier story has the key "${need}"`);
    if (before.has(key)) problems.push(`${key}: another story has this key too`);
    before.add(key);
    if (
      Object.values(story)
        .flat()
        .some((text) => HIDDEN.test(text))
    ) {
      problems.push(`${key}: remove headings, code fences and "<!--"`);
    }
    return problems;
  });
});
