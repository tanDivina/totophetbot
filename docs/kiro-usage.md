# How we used Kiro

Tot op het Bot is a skeleton for AI interviewers, plus four apps that use it: tour-onboarding, devpost-writer, finca-report and abuela. All four are live (landing page: https://totophetbot.vercel.app). A separate Kiro Crew app, in its own repo, runs the same interviews inside Crew chat. Almost all of the code was written by Kiro agents. This page says which Kiro tools did what, and where a human or another tool had to step in.

The project has 1,523 tests, all passing: skeleton 420, tour-onboarding 181, devpost-writer 400, finca-report 257, abuela 173 and the Crew app 92. 23 test files use fast-check for property-based tests.

We built with three Kiro surfaces, the Kiro CLI, Kiro Crew and the Kiro IDE, and shipped a fourth piece on Kiro Crew as a platform: a Crew app. They did different jobs, and the differences are the useful part.

## Spec-driven development

Every piece of work started as a spec in `.kiro/specs/`. Each spec has `requirements.md`, `design.md` and `tasks.md`.

| Spec | What it covers | Tasks ticked in the file |
|---|---|---|
| `skeleton-core` | The engine: schema, session state machine, planner, extractor, summary, export, providers, CLI, hooks | 7 of 7 |
| `devpost-writer` | GitHub and rules readers, checklist, story draft with claim check, export, web app | 8 of 8 |
| `tour-onboarding` | EN/ES prompts, four exports, mobile web app | 6 of 6 |
| `finca-report` | Spanish field report with voice input (spec, schema, prompts, voice logic, exports, web app) | 7 of 7 |
| `abuela` | Family recipe interview: core (tasks 1 to 8) in the Kiro IDE, web skin (tasks 9.1 and 9.2) by a Kiro CLI agent | All done |
| `crew-app` (in the Crew app repo) | Library, MCP server, backend, dashboard page, agent | 4 of 4 |

All four apps are live, with samples and READMEs. finca-report and abuela are the two stretch apps in `product.md`, and both were built on after the two main apps were done.

The format is the same everywhere. Requirements are user stories with `WHEN ... THEN ... SHALL` lines, numbered so they can be cited. The design cites them as `R4.3`. Tasks cite them too. Tests then carry the number in their title, for example `any change to an approved session invalidates the approval (R2.3)` and `a cross-field rule failure is flagged on maxGroup and clears when the answer is fixed (R3.4)`. You can follow one requirement from the sentence to the test.

The scaffold dates from November 10: the steering files and the `skeleton-core` requirements and task list were drafted by Claude Code in Kiro's spec format and committed (`bd20fd6`). Kiro's first job was task 1 of that spec on December 1, which included writing `skeleton-core/design.md` (`cc06f24`). From there on Kiro wrote the design documents and the code. On December 1 the `devpost-writer` and `tour-onboarding` specs were added (commit `a0020e9`). Claude Code drafted those two, and Kiro refined and implemented them. See the disclosure at the end.

### How tasks were split so agents never collided

Agents ran in parallel, so each task had to own its files. Three things made that work.

**Module boundaries in the design.** `skeleton-core/design.md` gives each folder one job: `session/`, `planner/`, `extract/`, `summary/`, `export/`, `providers/`. Only `providers/` may touch the network. Apps live in their own folders and may not fork the engine. If an app needs an engine change, it goes into `skeleton/` with its own tests.

**Allowed paths in every brief.** Each CLI agent was told which paths it could write. The `finca-report` tasks show the habit inside the spec: every task ends with a `Files:` list.

**Only the reviewer touched shared files.** The agents could not run npm. Installs, the lockfile and dependency pins were the reviewer's job between batches, for example `6e27e08` (Next.js and React added to both apps).

Three examples from the history:

1. **Five pieces in one batch.** Commit `979c9fb` landed the session state machine (task 3, `skeleton/src/session/`), the providers (`skeleton/src/providers/`), the hooks (task 7, `.kiro/hooks/`), and the design and schema for devpost-writer and for tour-onboarding (one folder each). No two of those share a file.
2. **Engine task next to app task.** Commit `8002d85` holds skeleton task 5 (summary hash, approval, export) and devpost-writer task 4 (rules reader and evidence checklist). One lives in `skeleton/`, the other in `apps/devpost-writer/`. A task that needed another task's output waited for the next round.
3. **A bug fixed once, for everyone.** The Crew app's interview tests showed that the skeleton flagged empty required fields as rule violations. The fix went into the skeleton (`96fd1ce`: `checkRecord` no longer flags empty required fields). Every app picked it up, and the Crew app vendored the fixed skeleton in `2228778`. That is what a skeleton is for.

## Steering

`.kiro/steering/` has three files.

- `product.md`: what the product is, the principles, the copy rules and the December 4 scope.
- `tech.md`: TypeScript strict, npm workspaces, JSON Schema with an `x-interview` extension, a `ModelProvider` interface, Vitest and fast-check, secrets only in the environment.
- `structure.md`: the folder layout and naming rules.

The principles became code and tests, not only text:

- "Never invent an answer" became the extractor's checks. A proposal is rejected when the path is unknown, the value is invalid, or the quote is not in the reply.
- "The summary is built by code" became the `summary/` module. No model call sits in it.
- "Nothing is logged with answer text" became a test (`never puts answer text in the error`) and a later fix (`6de4f03`: provider failures are logged by label only).
- "No em dashes, no emoji" became tests. The finca-report export test `writes no em dash and no emoji` checks it. In devpost-writer, `removeEmDashes` has a property test.

The Crew app has its own three steering files. They say the same things for that repo: never edit the vendored skeleton, keep the MCP server and backend free of npm dependencies, never log answer text, no em dashes, no emoji.

`tech.md` was written on November 10 with Amazon Bedrock as the default model. On December 2 the default became the Anthropic provider (`9de1ef2`), and the steering file was updated to say so; `MODEL_PROVIDER=bedrock` still selects Bedrock. `docs/model-providers.md` has the details.

## Agent hooks

There are two hook files in `.kiro/hooks/`. Both are enabled, both fire on `fileEdited`, and both ask the agent to run one command and report in one short line. Neither lets the agent edit files.

- **Run skeleton tests on save.** Fires on `skeleton/src/**/*.ts` and `skeleton/test/**/*.ts`. The agent runs `npm test --workspace @totophetbot/skeleton`. If tests fail, it lists each failing test, its error and the likely cause.
- **Validate app schema on save.** Fires on `apps/*/schema.json`. The agent runs `npx vite-node skeleton/scripts/check-schema.ts -- <saved file>`. That script loads the file with the skeleton's own loader (JSON Schema 2020-12 plus the `x-interview` checks). It prints `ok` and the schema id, or `FAIL` with a message. If it fails, the agent names the field path and what to change.

The hooks came from task 7 of `skeleton-core`, in the `979c9fb` batch. We kept no log of hook runs, so we make no claim about how often they fired. Most of the build ran in the CLI and in Crew, where the reviewer ran the same checks by hand between tasks.

## Kiro CLI, Kiro Crew Task Runner and Kiro IDE

**Kiro IDE.** Installed on November 10 but unused until December 2. The steering and the first spec were drafted outside Kiro (see the disclosure). On December 2 the IDE built the core of the fourth app, [`apps/abuela`](../apps/abuela) (spec tasks 1 to 8), so we could compare it with the other two surfaces. The hook files in `.kiro/hooks/` are in the IDE's hook format, so they fire for anyone who opens the repo in the IDE.

How the abuela session went (`.kiro/specs/abuela/`, commit `23106af`):

- **Spec mode, Build a Feature, Requirements first.** Before writing anything, Kiro read the steering and the tour spec. Without being asked, it noticed two mismatches: `tech.md` defaults to the Anthropic provider while the tour design still named Bedrock, and `product.md` still listed abuela as deferred.
- **Requirements (10, EARS style).** Kiro's summary flagged three things for review: the provider mismatch, skeleton requirement numbers it had cited without checking (4.3, 4.5 and 5.2, which turned out to be right), and wording its own detailing step had added (response times of 2 s and 1 s, at most 3 proposals per ingredient).
- **The correction.** We asked it to drop the timing requirements (model latency, so untestable) and the 3-proposal cap (new engine behaviour). Kiro widened the fix on its own, and rightly: it also rewrote 4.8 ("repeat a proposal once, then give up"), which was engine behaviour too, and listed every criterion it changed.
- **Design (223 lines).** It ended with a list of decisions to check: amounts stored as text, the person's original words set once and never overwritten, vague amounts handled by the skeleton's normal loop, both exports behind `requireApproved`, one property test. Every import was a public export of `@totophetbot/skeleton`. Approved as is.
- **Tasks (10).** Kiro added a task the prompt had not listed (language choice and provider wiring, for requirement 1). The tasks ran one by one in the IDE: 45 tests in 8 files, one fast-check property recorded with its PBT status, and the reuse test passing. Nothing under `skeleton/` changed.
- **What review caught.** All tests passed, but a type check found two errors that vitest hides. One test imported `ExportError` from a module that does not export it, so the value was `undefined` and `toThrow(ExportError)` could never fail. The same test called `buildRecord` with an extra argument. abuela also had no `tsconfig.json`. We sent this back to the IDE, which added it as task 8.1 and fixed it. Since then the typecheck is clean.

The web skin came afterwards. The IDE built the core (spec tasks 1 to 8), and a Kiro CLI agent wrote the skin (tasks 9.1 and 9.2) from the tour app's pattern, pointed at abuela's schema, prompts and exporters. The app then went live at https://totophetbot-abuela.vercel.app. Testing the live app found two crashes in the skeleton's `extract()` that the unit tests had missed. One was a model skip and one an invalid value, both for an array item (an ingredient) that the session did not hold yet. Kiro CLI agents fixed both in `skeleton/` with regression tests (`057aa47` and the commit after it). Every app gets the fixes. The abuela suite now has 173 tests and the skeleton 400.

**Kiro CLI.** The main builder. Agents ran as `kiro-cli chat --no-interactive` with the model `claude-sonnet-5.5`, and tools limited to reading and writing files. Up to five ran at the same time, each on one spec task with a list of allowed paths. They had no shell. So a reviewer ran the tests, the typecheck and `next build` between tasks, then committed. Commits from this work say Kiro in the message, such as `Kiro CLI batch: ...`.

**Kiro Crew Task Runner (Crew 0.14).** Used for whole tasks with many steps, through the dashboard (Compose tab, with Auto-approve on). Crew plans a graph of steps and runs independent steps in parallel, each run in its own git worktree. It reviews each step itself and commits per step on a `kirocrew/task/plan_*` branch. We merged each branch with `--no-ff`, which gives the `Merge Kiro Crew run: ...` commits.

What Crew ran: the planner and extractor (`e8e33eb`), the devpost story draft, claim check and exporters (`38c4e34`), the tour sample operator (`2f5368c`), the devpost sample (`860ad45`) and the finca-report spec (`92f5b03`). The devpost run took tasks 5 and 6 together and ended by ticking both boxes itself (`1df1c94`). Five Crew runs overlapped on December 1 in the evening. Their step commits are interleaved in the log.

How they differed:

| | Kiro CLI | Kiro Crew Task Runner | Kiro IDE |
|---|---|---|---|
| Unit of work | One spec task | A whole task, planned into steps | A whole feature: requirements, design, tasks |
| Parallelism | Several agents, paths set by us | Several steps, each in a git worktree | One task at a time |
| Review | The human reviewer, after the files exist | Self-review per step, then our merge | The human approves each phase on paper, before code |
| History | One commit per batch, made by the reviewer | One commit per step, one merge per run | No commits; the reviewer commits the app |
| Best at | Small, well-bounded tasks with exact files | Multi-step tasks that include tests | New features where the requirements are still open |

Lessons from running all three:

- **Crew is strongest on multi-step tasks with tests.** The tests give each step something to check.
- **A pure research step fails Crew's self-review.** A step like "study X" leaves no diff, so it fails, and the planner then re-plans the whole spec.
- **Set the workspace folder and Auto-approve in the dashboard.** The plain `kirocrew run` command ran in a default folder with no tool approval. It produced runs that passed without doing the work.
- **Stagger the starts.** Starting five Crew runs at once hit the 90 second agent start timeout. Starting them one after another fixed it.
- **The IDE says what it is unsure of.** It marked unchecked references and wording it had invented. The CLI agents returned finished files without such notes. That made the IDE slower, but corrections were cheap, because they happened on paper.
- **"All tests pass" is not "the tests can fail".** The IDE's checkpoint passed with a test that could never fail. A type check in review caught it. abuela now has a `typecheck` script, like the skeleton and devpost-writer.

## MCP and the Crew app

The main repo does not use MCP. The Crew app does, and it is where MCP matters.

The Crew app (`github.com/tanDivina/totophetbot-crew-app`) runs an interview in Crew chat. It was scaffolded with `kirocrew app init` and built by CLI agents against its own spec. It has four parts:

- **A vendored skeleton.** An esbuild bundle of the engine, without the model providers. Nothing in the app edits it.
- **A stdio MCP server** (`mcp/server.mjs`). It is plain Node with no npm dependencies and speaks JSON-RPC 2.0 by hand: `initialize`, `tools/list`, `tools/call` and `ping`.
- **An `interviewer` agent.** It is allowed eleven tools, all named `interview_*`: list schemas, start, next, record, confirm, skip, resolve conflict, add item, status, export and list sessions. The agent file registers the server inline, and its model is `auto`, so it uses the person's Kiro model and needs no API key.
- **A dashboard page and a backend.** The page lists sessions, shows the summary and its hash, and has the Approve button.

There is no approve tool. The agent proposes values with a quote. The engine checks the path, the value, the quote, conflicts and vague answers, and sends back a reason code when it rejects one. Only the person can approve, on the Interviews page. Export is refused until then, and again if anything changed after. The MCP test spawns the server and checks that `tools/list` has no approve tool and that the tool schemas are strict.

This is the same rule as in the main repo, in a different shape. The model proposes and code decides.

## Property-based tests

We used fast-check, as `tech.md` says. These are the real properties, by file.

Skeleton, `session-properties.test.ts`:

- Any sequence of up to 40 transitions keeps the session valid, never mutates a session (inputs are deep-frozen), and survives serialize then resume unchanged.
- A session that reaches approval resumes to an identical approved state.
- Any edit to an approved session (change, skip, reopen, flag invalid, add an item) drops the approval and returns to interviewing.
- Answering a confirmed field creates a conflict exactly when the new value differs.
- A cross-field rule failure is flagged on `maxGroup` and clears when the answer is fixed.
- Equal sessions serialize to equal text.

Skeleton, `summary.test.ts`:

- The summary hash changes whenever any confirmed value changes.
- Two sessions have the same hash exactly when their confirmed values and skipped paths are equal.
- The hash does not depend on key order, and it changes when the skipped paths change.

Skeleton, `export.test.ts`:

- Every approved, unchanged session exports, and the JSON equals the approved record.
- Export is refused once any confirmed value differs from the approved one (`changed-since-approval`), and after any edit through a transition (`not-approved`).

Skeleton, other files: rejected proposals never change state (`extract.test.ts`); the planner never returns an already filled field and never asks for more than the batch size (`planner.test.ts`); the turn guard allows exactly `min(requests, limit)` requests at one instant (`guard.test.ts`).

Apps:

- tour-onboarding and finca-report: every confirmed field appears in the Markdown export and no skipped field does. The same holds for the WhatsApp text, the JSON (and the JSON-LD in tour-onboarding). Finca-report adds that the file names carry the date only when it was confirmed, and that export refuses when the record changed after approval.
- devpost-writer checklist: a requirement is `met` only if its evidence exists in the confirmed record or the repo facts. A proposed, skipped, empty or conflicting value is never evidence. A manual rule is never `met` or `missing`.
- devpost-writer claim check: a number or URL taken from the record or the sources is never flagged, and a number found in neither is always flagged.
- devpost-writer export: section order stays in Devpost's order for any valid record.
- The tour-onboarding and devpost-writer web apps: the browser SHA-256 gives the same hex as Node for any string.

## What Kiro was best at, and where it needed help

Best at:

- **Following a spec to the letter.** Requirement numbers in the tasks turned into requirement numbers in the tests.
- **Steering rules in the output.** Copy rules, "no answer text in logs" and "never invent an answer" all show up in code and tests.
- **Many small, bounded tasks in parallel.** The CLI batches and the Crew runs finished the skeleton and two apps in about two days.
- **Property tests next to unit tests.** Kiro wrote both for the same task, not as a later pass.

Needed help:

- **Running things.** The CLI agents had no shell. A reviewer ran tests and builds. That caught a production build break in tour-onboarding (`e933547`: Next 15 cannot use TypeScript 7, so TypeScript 5 was pinned).
- **Real services.** The fake provider cannot show what the real API rejects. The Anthropic API returned a 400 for strict tool use unless every object schema sets `additionalProperties: false`, and the provider was changed to match (`1d63372`).
- **Review findings.** A review of the tour app turned up three skeleton fixes: the CLI line reader, an extractor `systemPrompt` option and a schema id check on export (`0753ed2`).
- **Crew setup and planning.** See the lessons above.
- **Keeping docs current.** The `tech.md` default and some task boxes fell behind the code until a review pass caught them.

## Disclosure: the reviewer role

Claude Code (Anthropic) acted as reviewer and integrator. It wrote the task briefs, ran the tests and builds, reviewed the diffs, made small fixes, merged and committed, and deployed to Vercel. The app code was written by Kiro agents. Claude Code also drafted the steering files and the `skeleton-core` requirements and task list on November 10 (`bd20fd6`), and the two app specs (devpost-writer and tour-onboarding) on December 1 (`a0020e9`). Kiro then wrote the design documents and implemented every task.

In the git log, commits that say Kiro or `step N` are agent work. The merges of Crew branches and small fixes that do not say Kiro CLI are the reviewer's.

At runtime the apps call Claude through one `ModelProvider` interface: the Anthropic API (default model Claude Opus 5.5) or Amazon Bedrock, picked with `MODEL_PROVIDER`. That is a product choice, separate from the tools used to build it.

Live apps: https://totophetbot.vercel.app (landing page), https://totophetbot-tour.vercel.app (App 1 of 5), https://totophetbot-devpost.vercel.app (App 2 of 5), https://totophetbot-finca.vercel.app (App 3 of 5) and https://totophetbot-abuela.vercel.app (App 4 of 5). App 5 of 5 is the Kiro Crew app: https://github.com/tanDivina/totophetbot-crew-app. Demo video: https://youtu.be/OoK10rl1yUo
