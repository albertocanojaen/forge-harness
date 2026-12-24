# forge-harness

A curated catalog of reusable instructions and tools for software development with AI. A workspace chooses a **bundle** for one step of the work, and gets the agents, skills, rules, prompts, MCP servers and scripts for it, in the format of its own environment:

| | Claude Code | GitHub Copilot in an editor | Copilot CLI | OpenCode |
| --- | --- | --- | --- | --- |
| Skills | `.claude/skills` | `.github/skills` | `.github/skills` | `.opencode/skills` |
| Agents | `.claude/agents` | `.github/agents` | `.github/agents` | `.opencode/agents` |
| Guidance | `.claude/rules` | `.github/instructions` | `.github/instructions` | `.opencode/guidance`, in `opencode.json` |
| Prompts | `.claude/commands` | `.github/prompts` | none, use the skill | `.opencode/commands` |
| Integrations | `.mcp.json` | `.vscode/mcp.json` | `.github/mcp.json` | `opencode.json` |

Each resource is written once here. `pnpm build` makes the files of each environment.

**Status:** one bundle, `review`. Forge cannot install bundles yet.

## What is where

| Folder | What it has |
| --- | --- |
| `capabilities/` | Skills, which are procedures with an exact output, and the agents that use them |
| `guidance/` | Engineering standards, each for all files or only for some |
| `compositions/` | The bundles: which resources go together for one step |
| `integrations/` | Connections to services from outside, as MCP servers |
| `support/` | Prompts, and fragments that several resources share |
| `validation/` | Good and bad examples of what each skill gives |
| `built/` | What Forge copies. Made by `pnpm build`, never by hand |

[docs/SPEC.md](docs/SPEC.md) has the rules for each kind, and what is not decided.

## Try a bundle

Needs Node 24 and pnpm.

```sh
pnpm install
node src/cli.ts unpack review claude-code ~/projects/my-app
node src/cli.ts unpack review opencode ~/projects/my-app context7   # with something optional
```

It writes the files in that folder and never replaces one. The other environments are `copilot` and `copilot-cli`.

## Change something

1. Change the source, not `built/`.
2. Run `pnpm build`, and then `pnpm check`: types, lint, tests, and that `built/` is up to date.
3. Commit both.
