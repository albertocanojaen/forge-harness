# Specification

## Rules

1. Every definition is a `.yml` file named after its `id`, and starts with `kind`, `id` and `description`. A field that is not in the table is an error.
2. Only two things are not definitions: the files in `assets/`, and the script of a tool.
3. No definition is for only one environment. The differences are in `src/render.ts`.
4. A skill says exactly what comes out, has a tool that checks it, has valid and invalid cases in `tests/`, and sentences in `choices/`.
5. A bundle has all that its agents need, and is for one step of the work or one part of the stack. One for the stack has only rules, each with `applies_to`.
6. No file has a secret, only the name of its variable.
7. What nothing uses is an error, for snippets, assets, templates and tools.
8. Forge copies files. It runs nothing from this repo on the computer of a person.

## Definitions

Fields with `?` can be left out.

| Folder | Fields after `kind`, `id` and `description` |
| --- | --- |
| `agents/` | `can` (from `read`, `search`, `edit`, `shell`, `web`), `skills?`, `levels`, `instructions` |
| `mcps/` | `url` with `token?`, or `command` with `env?` |
| `prompts/` | `argument_hint?`, `agent?` (does the work in a session of its own), `text` (`$ARGUMENTS` is what the person adds) |
| `rules/` | `title`, `applies_to?` (patterns without `,` and `{}`), `rules` |
| `skills/` | `title`, `input`, `rules?`, `steps`, `output` with `schema`, `example`, `check`, `rules?` |
| `snippets/` | `text` |
| `templates/` | `file`, `content` |
| `tools/` | `file` (next to the definition), `runs_with` (`node` or `bash`), `uses?` (other tools that must be next to it) |
| `tests/` | Only `kind`, `skill`, `files?` and `cases`, each with `name`, `valid`, `output`, and for an invalid one `says`: a part of what the check answers |
| `choices/` | Only `kind`, `skill`, `starts` (sentences that must start it) and `not`, each with `says` and `instead?`: the skill that should start. Without it, none should |
| `projects/` | `files` (paths of a real project) and `mcps?`: each server that it can have, with the variable of its token or nothing. Each bundle for the stack counts for at least one of the files. Agents never get this |
| `trials/` | `bundle`, `prompt`, `files`, `change?` (on a branch), `is?` (fields of the result), `finds?` and `avoids?` (patterns in the answer), `leaves?` (patterns in files), `proof?` (tests that the agent never sees), `large?` (files made of one line many times, with its number for `{n}`), `max_output?` (the most characters that the tools may give the agent) |

`harness.yml` has `kind`, `name`, `version` and `bundles`. A bundle has `id`, `step`, `description`, the lists `skills`, `agents`, `rules`, `prompts` and `mcps`, then `optional.mcps` and `conflicts`. `packages` names the npm packages that a bundle is for, and every bundle with only rules needs it. Forge shows such a bundle first in a repo that has one of them, and installs nothing by itself.

`levels` of an agent has `economy`, `balanced` and `thorough`, each with `model` (`small`, `standard` or `strong`) and `effort` (`low`, `medium`, `high`, `xhigh` or `max`). The names of the models are only in `MODELS` of `src/render.ts`.

What a bundle always loads has at most 2500 characters: the names and descriptions of its skills, agents and prompts, and all its rules.

A text uses a snippet as `{{snippet:ID}}`. A skill can also use `{{asset:FILE}}` and `{{template:ID}}`: the file goes with the skill, and the text gets a link to it.

The check of a skill first compares the result with its schema, with the tool `check-schema`, and then with rules of its own. The schema uses only the words that `check-schema` knows; a test says when it does not.

`src/schema.ts` is what checks all of this.

## Where it goes

| | Claude Code | GitHub Copilot in an editor | Copilot CLI | OpenCode |
| --- | --- | --- | --- | --- |
| Skills | `.claude/skills` | `.github/skills` | `.github/skills` | `.opencode/skills` |
| Agents | `.claude/agents` | `.github/agents` | `.github/agents` | `.opencode/agents` |
| Rules | `.claude/rules` | `.github/instructions` | `.github/instructions` | `.opencode/rules`, in `opencode.json` |
| Prompts | `.claude/commands` | `.github/prompts` | none, use the skill | `.opencode/commands` |
| MCP servers | `.mcp.json` | `.vscode/mcp.json` | `.github/mcp.json` | `opencode.json` |

Assets, templates and tools go in the folder of the skill that uses them.

## What Forge reads

`built/index.yml` lists each bundle with its step and, for each environment, its files: `path` in the workspace, `source` in `built/`, and `sha256`. A file with `merge` is JSON that the workspace can have already, so only the missing keys are added. `optional` has what a person can choose, and `mcps` the variables that they must set. `levels` has the files of each cost level, which take the place of those with the same path in `files`. `agents` says which model and effort each level gives an agent, only for people to read. A Forge that does not know levels installs `files`: agents with the model of the session.

## Limits of the environments

- OpenCode loads rules for all files. The text says for which ones they count.
- Copilot CLI has no prompt files. The skill does the same.
- Copilot cannot start a prompt in a session of its own, so `agent` changes nothing there.
- An agent with `shell` can change files, also when it has no `edit`. Its text forbids it, but nothing stops it.
- An agent in a session of its own cannot ask the person. When something is missing, it stops and says what.
- With a cost level, the agents of OpenCode need the provider Anthropic. Claude Code and Copilot take another model when one is not available.
- OpenCode also reads `.claude/skills`. A workspace with both gets each skill twice, with the same text.

## How it fits with Forge

- The skill `plan-sprint` writes `forge-plan.yaml`, which the tab Plan of Forge reads. `decide-architecture` uses the topics and the format for restrictions of Forge. `build-story` puts the id of each criterion in the name of its test, which is how Forge finds the proof.
- `prepare-release` checks a release and never makes one. In a project from the template `product`, its way back is the workflow Production, as `docs/DEPLOY.md` says.
- The bundles are for people who work with an agent themselves. The agent that Forge starts in CI ignores the files of the checkout, so that a pull request cannot change its instructions.
- Forge pins the commit of the catalog in `.forge/harness.lock`. Another version comes only with `forge harness update` or a pull request of the page.
- When a new version changes a file that somebody changed too, Forge shows the difference and asks.

## Not decided

- If Forge offers bundles when it creates a new project.
