# forge-harness

A curated catalog of reusable instructions and tools for software development with AI. A workspace chooses a **bundle** for one step of the work, and gets what it needs in the format of its own environment: Claude Code, GitHub Copilot, Copilot CLI or OpenCode.

Everything is defined once, in YAML with fixed fields. `pnpm build` makes the files of each environment.

**Status:** one bundle, `review`. Forge cannot install bundles yet.

## Structure

| Place | What it has |
| --- | --- |
| `harness.yml` | The version, and the bundles: which resources go together for one step |
| `agents/` | Who does the work, and what they can do |
| `assets/` | Files that a skill reads, such as lists of questions |
| `mcps/` | Connections to services from outside |
| `prompts/` | Requests that a person starts by name |
| `rules/` | Engineering standards, for all files or only for some |
| `skills/` | Procedures, each with an exact output |
| `snippets/` | Text that several resources share |
| `templates/` | Forms that an agent fills in |
| `tests/` | Valid and invalid results of each skill |
| `tools/` | Scripts, each with a definition |
| `built/` | What Forge copies. Made by `pnpm build`, never by hand |
| `src/` | The program that checks and builds the catalog |

[docs/SPEC.md](docs/SPEC.md) has the fields of each kind.

## Try a bundle

Needs Node 24 and pnpm.

```sh
pnpm install
node src/cli.ts unpack review claude-code ~/projects/my-app
node src/cli.ts unpack review opencode ~/projects/my-app context7   # with something optional
```

It writes the files in that folder and never replaces one. The other environments are `copilot` and `copilot-cli`.

## Change something

1. Change the definition, not `built/`.
2. Run `pnpm build`, and then `pnpm check`: types, lint, tests, and that `built/` is up to date.
3. Commit both.
