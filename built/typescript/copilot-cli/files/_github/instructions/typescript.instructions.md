---
description: How TypeScript is written
applyTo: "**/*.ts,**/*.tsx,**/*.mts,**/*.cts"
---

# TypeScript

- `strict` stays on. Do not silence the compiler with `any`, `!`, `as` or `@ts-ignore`. When there is no other way, say why in a comment.
- What comes from outside is `unknown` until a schema has checked it. Take the type from the schema, and do not write it a second time.
- Give states that exclude each other a union with a field that names the state, and not several optional fields. Let the compiler find a case that is missing.
- Wait for each promise, or handle its error where you start it. Work that does not depend on each other runs together with `Promise.all`.
- Throw only an `Error`, and keep the first one in `cause`. In a `catch`, the value is `unknown`.
- Everything that waits for a network has a time limit, such as `AbortSignal.timeout`.
- Write the type of what a module exports. Inside a function, let the compiler find it.
- Use `import type` for what is only a type.
