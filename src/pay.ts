import { createInterface } from "node:readline/promises";

/** Says the largest cost, and asks a person. Without a yes, nothing that costs money may start. */
export async function agreed(count: number, what: string, max: number, yes: boolean) {
  console.log(
    `${count} ${what}, each at most $${max.toFixed(2)}: together at most $${(count * max).toFixed(2)}, and normally much less.`,
  );
  if (yes) return true;
  const line = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await line.question("Start? (y/N) ");
  line.close();
  return /^y(es)?$/i.test(answer.trim());
}
