// Checks a result of the skill decide-architecture.
import { check } from "./check-schema.mjs";

const TOPICS = ["shape", "apps", "data", "services", "delivery"];
check(({ decisions, restrictions }) => {
  const ids = restrictions.map(({ id }) => id);
  return [
    ...TOPICS.filter((topic) => !decisions.some((one) => one.topic === topic)).map(
      (topic) => `decisions: nothing is decided about "${topic}"`,
    ),
    ...ids
      .filter((id, i) => ids.indexOf(id) !== i)
      .map((id) => `restrictions: "${id}" is there twice`),
  ];
});
