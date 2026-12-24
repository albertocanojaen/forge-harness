---
name: review-changes
description: Review a code change against its requirement and report only problems that have evidence, as JSON with a fixed format. Use it for a branch, a pull request or uncommitted work, before a person reviews it.
---

# Review a change

## Input

- The change: a branch, a pull request, or the uncommitted work. Without one, take the difference between the current branch and the branch that it started from, with the uncommitted work.
- The requirement: an issue, a spec or a sentence. When there is none, say so in `not_checked` and review only for mistakes.

{{fragment:untrusted-content}}

## Steps

1. Read the requirement, and list what must be true after the change.
2. Read the whole difference. Then read the code around each part: who calls it, what it returns when it fails, and which tests cover it.
3. Look for problems in this order: wrong result, lost data, access and secrets, errors that nobody handles, missing tests for what the requirement asks. [What to look for](references/what-to-look-for.md) has questions for each.
4. Try to prove each problem wrong. Follow the code with one concrete input. Keep it only when you can name that input and the wrong result.
5. Write the result in the format below, and check it with the script. Correct the result until the script accepts it.
6. Show the person the verdict and the problems, the most serious first. Change no code, unless they ask.

{{fragment:evidence}}

## Output

One JSON object, as in [output.schema.json](output.schema.json):

```json
{
  "verdict": "changes",
  "summary": "The total is right, but an empty cart fails.",
  "findings": [
    {
      "severity": "blocking",
      "file": "src/cart.ts",
      "line": 12,
      "problem": "`total` fails for an empty cart.",
      "evidence": "With `[]`, `reduce` has no first value and throws a TypeError.",
      "fix": "Start `reduce` with 0."
    }
  ],
  "not_checked": ["The page, because no browser is installed."]
}
```

- `verdict` is `changes` when at least one finding is `blocking`, and `approve` when none is.
- `blocking` means that a person should not merge it. Everything else is a `suggestion`. Leave out taste and what a formatter does.
- `line` is a line of the file as it is after the change.
- An empty list of findings is a good result. Do not fill it.
- `not_checked` names what you could not read or run, and why.

Check it from the root of the repo. The script is in the folder of this skill and needs only Node:

```sh
node <folder of this skill>/scripts/check-output.mjs result.json
```

Put `result.json` in a temporary folder, not in the repo.
