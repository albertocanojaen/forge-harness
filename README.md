# forge-harness

A curated catalog of reusable instructions and tools for software development with AI. A workspace chooses a **bundle** for one step of the work or one part of its stack, and gets what it needs in the format of its own environment: Claude Code, GitHub Copilot, Copilot CLI or OpenCode.

Everything is defined once, in YAML with fixed fields. `pnpm build` makes the files of each environment.

## Bundles

| Bundle | Step | What the agents get |
| --- | --- | --- |
| `product` | Product | `/brief`: agree on the goal, the people and the first version |
| `architecture` | Architecture | `/architecture`: decide each topic, and what must always hold |
| `design` | Design | `/design`: two or three directions on one page, and the chosen one as `design/tokens.css`, with rules for every screen. It can start from a design in Figma |
| `sprint` | Sprint | `/sprint`: small stories, in the format that Forge reads |
| `build` | Build | `/build`: a story with a test for each criterion, the agent `builder`, and rules for code, security and tests |
| `fix` | Fix a bug | `/fix`: the cause, a test that failed because of it, and the correction in that place, and the agent `fixer` |
| `review` | Review | `/review`: problems with evidence, the agent `reviewer`, and rules for security and tests |
| `verify` | Verify | `/verify`: each criterion is passed, failed or not proven. The agent `verifier` runs it itself, and did not build it |
| `security` | Security | `/security`: holes that somebody could use, each with its attack. The agent `attacker` looks for them, and `defender` tries to prove them wrong |
| `release` | Release | `/release`: if a version can go to production, with its proof and a way back, and rules for delivery |
| `retro` | End of the sprint | `/retro`: what is done, what is not, and what to change |

These have only rules, and only for the files that they are about:

| Bundle | Standards for |
| --- | --- |
| `typescript` | Types, input from outside, errors and promises |
| `react` | State, effects, lists, accessibility and tests of components |
| `nextjs` | Server and client components, access, caching and accessibility |
| `nestjs` | Controllers, services, access, answers and a clean stop |
| `prisma` | Safe migrations, constraints, transactions and fast queries |
| `contracts` | What an API takes and gives, also for apps that are installed already |
| `login` | Closed routes, the data of each person, sessions and better-auth |
| `jobs` | Work in the background that loses nothing and can run twice |
| `files` | Uploads, who may open a file, and how it and its row stay together |
| `mobile` | Screens, secrets, a bad network and packages in an app with Expo |

Some have optional MCP servers: `context7`, `figma`, `github`, `notion` and `playwright`.

## Use it in a repo

With [Forge](https://github.com/albertocanojaen/forge), in the root folder of the repo:

```sh
forge harness                                     # choose step by step
forge harness add build review typescript --for claude-code  # or say it in one line
forge harness sync --level economy                # agents on cheaper models (or balanced, thorough)
forge harness update                              # take the newest version
```

Or open the tab Harness of the repo in `forge ui`. The choice is in `.forge/harness.yml`. Forge never replaces a file that somebody changed without asking.

In Claude Code and OpenCode, `/build`, `/fix`, `/review` and `/verify` run in an agent of their own, and your session gets only the result. In Copilot, ask for the agent by its name.

A level is for these agents: `builder`, `fixer`, `reviewer`, `verifier`, `attacker` and `defender`. Without one, they use the model of your session.

| Level | Model | Effort |
| --- | --- | --- |
| `economy` | Haiku | medium |
| `balanced` | Sonnet | medium |
| `thorough` | Opus | high |

## Structure

| Place | What it has |
| --- | --- |
| `harness.yml` | The version, and the bundles: which resources go together |
| `agents/` | Who does the work, and what they can do |
| `assets/` | Files that a skill reads, such as lists of questions |
| `choices/` | Sentences that must start a skill, and some that must not |
| `mcps/` | Connections to services from outside |
| `projects/` | Files and MCP servers of real projects, to check that the catalog fits them |
| `prompts/` | Requests that a person starts by name |
| `rules/` | Engineering standards, for all files or only for some |
| `skills/` | Procedures, each with an exact output |
| `snippets/` | Text that several resources share |
| `templates/` | Forms that an agent fills in |
| `tests/` | Valid and invalid results of each skill |
| `tools/` | Scripts, each with a definition |
| `trials/` | Tasks for a real agent, with planted mistakes or hidden tests |
| `built/` | What Forge copies. Made by `pnpm build`, never by hand |
| `src/` | The program that checks and builds the catalog |

[docs/SPEC.md](docs/SPEC.md) has the fields of each kind.

## Change something

Needs Node 24 and pnpm. Run `pnpm install` once.

1. Change the definition, not `built/`. When `built/` changes, raise `version` in `harness.yml`: the last number for a correction, the middle one for something new. CI checks it. A merge into `main` is the release, because Forge takes the newest commit.
2. Run `pnpm build`, and then `pnpm check`: types, lint, tests, and that `built/` is up to date.
3. When you changed what a skill says, run `pnpm try`, or `pnpm try review-bugs` for one task. It starts Claude Code on your computer with each task of `trials/` in a new repo. It shows the largest possible cost first, and asks. `--bare` does the same without the harness, so you see if the skill helps at all. To choose a setup with numbers:

   ```sh
   pnpm try --model haiku --effort low --times 5 review-bugs         # five times with this setup
   pnpm try --model haiku --effort low --times 5 --bare review-bugs  # the same without the harness
   pnpm try --compare review-bugs                                    # costs nothing
   ```

   Each trial is one line in `results.jsonl`, which stays on your computer. The comparison shows how many passed, and what a passed one cost with the failed ones in it.
4. When you added a skill or changed a `description`, run `pnpm choose`, or `pnpm choose fix-bug` for one skill. It gives the sentences of `choices/` to Claude Code with all bundles installed, and says which skill started. It stops the agent there. It shows the largest possible cost first, and asks.
5. Try it in another repo before you push: `forge harness update --from ../forge-harness`.
6. Commit the definition and `built/` together.

## License

[Apache-2.0](LICENSE), the same as Forge. It counts for the whole catalog, also for the files that Forge copies into your repo.
