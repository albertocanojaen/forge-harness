---
description: Say for each criterion of a story if it is passed, failed or not proven
argument-hint: "[story, issue, branch or pull request]"
context: fork
agent: verifier
background: false
---

Say what is proven of this story: $ARGUMENTS

When no change is named, take the difference between this branch and the branch that it started from, with the uncommitted work. When you find no criteria, say so and stop.
