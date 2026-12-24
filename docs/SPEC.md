# Specification

## Goal

A team chooses a bundle for a step of its work and gets the same way of working in every environment that it uses. The resources are few, tested and maintained in one place.

## Rules

1. A resource has no text for only one environment. The differences are in `src/render.ts`.
2. A skill says exactly what comes out, in a section "Output". When the output is data, it has `output.schema.json`, a script that checks it, and good and bad examples in `validation/`.
3. An agent gets only the tools that it needs, from `read`, `search`, `edit`, `shell` and `web`.
4. A bundle has all that its agents need, and is for one step.
5. No file has a secret, only the name of its variable.
6. Forge copies files. It runs nothing from this repo on the computer of a person.

## Resources

| Kind | File | Fields |
| --- | --- | --- |
| Skill | `capabilities/skills/ID/SKILL.md`, with `references/`, `scripts/` and assets next to it | `name`, `description` |
| Agent | `capabilities/agents/ID.md` | `name`, `description`, `tools`, `skills` |
| Guidance | `guidance/ID.md` | `description`, `applies_to` (patterns without `,` and `{}`) |
| Prompt | `support/prompts/ID.md`, with `$ARGUMENTS` for what the person adds | `description`, `argument_hint` |
| Fragment | `support/fragments/ID.md`, used as `{{fragment:ID}}` | none |
| Integration | `integrations/ID.yaml`, the format of Forge | `id`, `description`, and `url` with `token`, or `command` with `env` |
| Composition | `compositions/ID.yaml` | `id`, `step`, `description`, the lists of resources, `optional`, `conflicts` |

## What Forge reads

`built/index.json` lists each bundle with its step and, for each environment, its files: `path` in the workspace, `source` in `built/`, and `sha256`. A file with `merge` is JSON that the workspace can have already, so only the missing keys are added. `optional` has what a person can choose, and `integrations` the variables that they must set.

## Limits of the environments

- OpenCode loads guidance for all files. The text says for which ones it counts.
- Copilot CLI has no prompt files. The skill does the same.
- An agent with `shell` can change files, also when it has no `edit`. Its text forbids it, but nothing stops it.
- OpenCode also reads `.claude/skills`. A workspace with both gets each skill twice, with the same text.

## Not decided

- How Forge names the version: a commit, as for its templates, is the proposal.
- What happens with a file that a person changed, when a newer version of the bundle comes.
- The next bundles. The steps of Forge are a good list: product, architecture, sprint, build, review, end of the sprint.
- If a paid test with real models checks what a skill gives.
