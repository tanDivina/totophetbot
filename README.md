# Tot op het Bot

**The bones of every AI interview.**

**Live: https://totophetbot.vercel.app** (landing page, with a link to each of the four web apps)

**Demo video (2:58): https://youtu.be/OoK10rl1yUo**

*Tot op het bot* is Dutch for "to the bone": digging into something until you know all of it. And yes, *bot*.

Tot op het Bot is an open-source skeleton for AI interviewers. You give it a schema. It interviews a person until every field is filled, checks each answer, flags gaps and conflicts, shows a summary the person approves, and exports the result. Change the schema and you have a different app.

Built for **Kiroween 2026**, with [Kiro](https://kiro.dev). Categories: Skeleton Crew, and the bonus category Best Kiro Crew App. MIT license.

## Try it

Start at the landing page: https://totophetbot.vercel.app

| App | Who it interviews | What comes out | Live |
|---|---|---|---|
| App 1 of 5: [`apps/tour-onboarding`](apps/tour-onboarding) | A small tour operator | A booking-ready tour listing | https://totophetbot-tour.vercel.app |
| App 2 of 5: [`apps/devpost-writer`](apps/devpost-writer) | A hackathon builder | A Devpost story and a rules checklist | https://totophetbot-devpost.vercel.app |
| App 3 of 5: [`apps/finca-report`](apps/finca-report) | A farmer, after a day in the field | A dated field report, in Spanish or English | https://totophetbot-finca.vercel.app |
| App 4 of 5: [`apps/abuela`](apps/abuela) | A grandparent or relative | A family recipe card and its story | https://totophetbot-abuela.vercel.app |
| App 5 of 5: [totophetbot-crew-app](https://github.com/tanDivina/totophetbot-crew-app) (own repo) | Anyone, in Kiro Crew chat | The same checked record, approved on the Crew dashboard | Installs into Kiro Crew |

All five run the same skeleton. The four web apps store no answers on a server; the Crew app keeps sessions as local files.

![One skeleton, five apps](docs/img/five-apps.jpg)

## The idea

A schema says what must be known. The skeleton asks until it is known, and checks what it hears.

**In:** a JSON Schema (draft 2020-12). Each field can carry an `x-interview` hint: a question, examples, a language, a sensitive flag and an ask order. Questions and examples can be given per language, for example English and Spanish.

**Out:** an interview record that was checked field by field, approved by the person, and exported.

### The model proposes, code decides

The model reads a reply and proposes values. It never writes to the record. Code runs every proposal through these checks, in this order:

1. **Shape.** The model output must have the expected structure. If it does not, the whole output is dropped.
2. **Path known.** The field must exist in the schema.
3. **Value valid.** The value must satisfy that field's rules in the schema, including rules across fields, such as a maximum group size that is not below the minimum.
4. **Quote found.** The model must copy the exact words the value came from. If those words are not in the reply (or in the supplied document), the value is dropped.
5. **Source.** A value read from a document, such as a README, never counts on its own. It stays proposed until the person confirms it.
6. **Conflict or correction.** A clear correction ("make that 5, my sister is joining") replaces the old value. A different value with no sign of a change overwrites nothing: the interview shows both values and asks which one is right.
7. **Vague answers.** "Early morning" becomes a concrete proposal with a stated assumption. It stays proposed until the person says yes.

Then the person stays in control:

- The person can skip a question, go back and change an answer.
- The approval summary is built by code from the stored answers. The model does not write it.
- Approval is bound to a sha-256 hash of that summary. Skipped fields are part of the hash.
- Exports come only from an approved, unchanged record. If anything changed after approval, or nothing was approved, the export is refused.
- Nothing invented: a field is filled only from what the person said or from a source the app was given. Otherwise it stays empty and becomes a question.

![The model proposes, code checks, the person approves](docs/img/rule.jpg)

## The apps

### App 1 of 5: tour-onboarding

[`apps/tour-onboarding`](apps/tour-onboarding). Live: https://totophetbot-tour.vercel.app

A bilingual (English and Spanish) interview on a phone-sized screen. It turns a small tour operator's answers into a listing, with several tours per operator.

- Exports, all built by code: JSON, Markdown, WhatsApp text and schema.org JSON-LD (`TouristTrip`).
- Its [README](apps/tour-onboarding/README.md) lists exactly what was written for the app and shows the reuse proof: a test runs the skeleton's own command line interview on its schema with no web skin.

![The JSON-LD export, built by code](docs/img/jsonld-export.jpg)

### App 2 of 5: devpost-writer

[`apps/devpost-writer`](apps/devpost-writer). Live: https://totophetbot-devpost.vercel.app

It first reads two sources: a public GitHub repo (README, license, file list, manifest and the `.kiro/` folder) and the hackathon rules, pasted or from a Devpost URL. Values found there are proposed, with the file as the source, and the person confirms them. It then asks only about what is still missing.

- A rules checklist built by code. Each requirement is `met`, `missing` or `unknown`. `met` points to evidence.
- After approval, a story draft. A claim check flags any number, URL or product name in the draft that is not in the approved record. The person sees the flags before export.
- Exports: Devpost-ordered Markdown, the checklist as Markdown, and the approved record as JSON.

### App 3 of 5: finca-report

[`apps/finca-report`](apps/finca-report). Live: https://totophetbot-finca.vercel.app

A Spanish voice field report: a farmer answers by voice or typing after a day in the field and gets a dated report, a WhatsApp text, Markdown and JSON. All 7 spec tasks are done, and the whole app was built task by task by Kiro CLI agents. It is a Next.js app with voice input.

- `schema.json`, with Spanish and English hints on every field. The schema checks that a worker's hours are above 0 and at most 14, that a harvest or input amount always comes with a unit (and the other way round), and that the report date is a real date. Worker names are marked sensitive.
- Spanish and English prompts and labels. The prompts tell the model to read "ayer" as a full date, never to store a future date, and to use the plots already named. Those last two are prompt rules, not schema rules.
- Voice input. It tries `es-PA`, then `es-419`, then `es`, and falls back to typing. The transcript can be edited before it is sent. The logic is tested with a fake speech recognizer.
- Exports built by code from the approved record: JSON, Markdown and WhatsApp text, with the report date in the file name.
- A fictional sample farm, in two sample interviews.

### App 4 of 5: abuela

[`apps/abuela`](apps/abuela). Live: https://totophetbot-abuela.vercel.app

A bilingual (English and Spanish) interview of a grandparent or relative about one family recipe and the story behind it. It keeps the person's own words for amounts ("un puñito"), proposes a concrete value when an amount is vague, and lets the person confirm it. The core (spec tasks 1 to 8) was built in the Kiro IDE. The web skin (spec tasks 9.1 and 9.2) was written afterwards by a Kiro CLI agent.

- A recipe card as Markdown and the approved record as JSON, both built by code after approval.
- No engine code: a test scans its imports and checks that `skeleton/` was not changed for this app.
- Testing the live app found two crashes in the skeleton's `extract()`, one on a model skip and one on an invalid value, both for an array item the session did not hold yet. Kiro CLI agents fixed both, with regression tests.

### App 5 of 5: the Kiro Crew app

A separate repo, [totophetbot-crew-app](https://github.com/tanDivina/totophetbot-crew-app), runs the same skeleton inside Kiro Crew chat. Same schema in, same checked interview out, in a different place. A custom interviewer agent gets its own MCP server with eleven `interview_*` tools and no approve tool: only the person approves, on the Interviews page.

![The Crew app](docs/img/crew-app.jpg)

## How a new app is made

A new app is a schema plus a few small files. No engine code.

1. **Schema.** Write `schema.json` with `x-interview` hints. This says what must be known and how to ask for it.
2. **Prompts.** A short framing for the extractor, such as the language and the kind of person being interviewed. The skeleton keeps its own rules in the prompt and puts them last.
3. **Exports.** Templates that turn the approved record into files. They call the skeleton's `requireApproved` gate first, so a changed record produces nothing.
4. **Skin.** A UI, or none. The command line interview runs any schema with no skin at all.

Apps import `@totophetbot/skeleton` only through its public entry point.

A Kiro hook validates every `apps/*/schema.json` when you save it.

## Repo layout

```
skeleton/                 the shared interviewer core (@totophetbot/skeleton)
  src/schema/             schema loading, x-interview checks, Ajv validation
  src/session/            state machine, save and resume
  src/planner/            picks the next questions (at most 3)
  src/extract/            model reply to checked proposals
  src/summary/            code-built summary and sha-256 hash
  src/export/             JSON and Markdown exporters, and the approval gate
  src/providers/          ModelProvider, Anthropic, Bedrock and a scripted fake
  src/guard/              turn limit and rate limit for server routes
  src/cli/                the command line interview
  bin/totophetbot.mjs     the CLI launcher
  test/
apps/<name>/              one folder per app: schema, prompts, exports, skin, samples, tests
docs/model-providers.md   provider settings
docs/kiro-usage.md        how Kiro was used to build this
.kiro/steering/           product, tech and structure notes
.kiro/specs/              requirements, design and tasks for each part
.kiro/hooks/              agent hooks
```

The skeleton has no UI and no framework dependency. Apps are Next.js (App Router) apps. `skeleton/package.json` points at `src/index.ts`, and Next compiles the skeleton from source, so there is no build step for the skeleton.

## Models

The skeleton talks to a model through one interface, `ModelProvider`.

- **Default:** Claude through the Anthropic API. Set `ANTHROPIC_API_KEY`.
- **Option:** Claude on Amazon Bedrock. Set `MODEL_PROVIDER=bedrock` and use the standard AWS credentials.
- **Tests:** a scripted fake provider. No network, no keys.

Model output that changes state is structured and validated by code before it is applied. Free text from the model is only ever a message to the person.

Settings, defaults and the request limits are in [docs/model-providers.md](docs/model-providers.md). Keys belong in `.env.local` or the host's environment, never in code.

## Run it

You need Node 20 or newer.

```
npm install
```

### The command line interview

```
export ANTHROPIC_API_KEY=your-key-here
node skeleton/bin/totophetbot.mjs interview apps/tour-onboarding/schema.json
```

Options: `--lang es` for the session language (default `en`), `--out dir` for the export folder, and `--fake script.json` to use a scripted model instead of a real one. In the interview, type `/skip` to skip a question, `/done` to finish the optional questions, and `/quit` to stop. After you approve, it writes a JSON file and a Markdown file.

### An app

Create `apps/tour-onboarding/.env.local` (or `apps/devpost-writer/.env.local`) with:

```
MODEL_PROVIDER=anthropic
ANTHROPIC_API_KEY=your-key-here
```

Then:

```
npm run dev -w @totophetbot/tour-onboarding
```

## Tests

```
npm test
```

This runs the tests of the skeleton and of every app. They use the scripted fake provider, so they need no network and no credentials. Property-based tests (fast-check) cover the session state machine, the summary hash and the exports.

## Privacy

- The interview is saved in the browser. The server keeps no answers.
- Each turn, the browser sends the session and the new reply to one API route. The server asks the model, returns the updated session, and keeps nothing.
- Nothing is logged with answer text.
- Server routes have a turn limit and a rate limit. See [docs/model-providers.md](docs/model-providers.md).

## Built with Kiro

The whole project was built spec first with [Kiro](https://kiro.dev): steering files, specs for each part, and agent hooks. See [docs/kiro-usage.md](docs/kiro-usage.md) for how each Kiro feature was used.

![Three Kiro tools at once](docs/img/kiro-tools.jpg)

![One requirement, from the sentence to the test](docs/img/requirement-to-test.jpg)

## License

MIT
