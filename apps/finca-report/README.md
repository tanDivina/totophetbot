# finca-report

**App 3 of 4.** A voice-first interview that turns a farmer's day in the field into a dated field report.

Live demo: https://totophetbot-finca.vercel.app

This is one of the apps built on the [Tot op het Bot](../../README.md) skeleton. It is a schema, prompts, voice input, export templates and a small web skin. The interview engine is the skeleton's.

## What it does

After a day of work, a farmer is tired and often has dirty hands. Typing is slow. So this app lets them talk.

- The farmer picks Spanish or English and the day of the report. Spanish is the default.
- They answer by voice or by typing. Typing always works, even when voice does too.
- The bot asks a few questions at a time. It goes through the plots one by one. For each plot it asks the work done and the harvest. It then asks about pests and diseases, the weather, who worked and for how many hours, inputs used, problems and next actions.
- The farmer can skip a question, go back and change an answer.
- At the end the farmer reads a summary and approves it.

After approval the app gives three exports. All of them are built by code from the approved answers, and the report date is in every file name:

- **WhatsApp text**: a short plain text with a copy button. No Markdown signs, so it pastes cleanly into a chat. It leaves out worker names.
- **Markdown**: the full field report, with one section per plot and the day totals. It keeps the worker names.
- **JSON**: the approved record.

Fixed words in the exports (headings, weather words, units) follow the chosen language. The farmer's own words, such as a note or a problem, stay as they said them. The app does not translate them.

## How it reuses the skeleton

The skeleton does the interview: it reads the schema, picks the next questions, checks every value, builds the summary and guards the export. This app only brings its own material.

Written for this app:

| What | Where |
|---|---|
| Schema, with Spanish and English questions on every field, the hours and unit rules, and worker names marked sensitive | `schema.json` |
| Prompts for the extractor (Spanish and English) and the framing of each question | `src/prompts/` |
| Labels and fixed phrases in both languages | `src/labels.ts` |
| Voice input: language order, error mapping, the editable transcript box, plain-language notices | `src/voice/` |
| Export templates: JSON, Markdown, WhatsApp text | `src/export/` |
| Web skin: screens, interface text, browser storage, the one API route | `app/`, `src/web/`, `next.config.mjs` |

Also in the folder: `samples/` (two fictional interviews) and `test/`.

**No engine code was added.** Nothing in this app is a copy or a change of a skeleton module. The app imports `@totophetbot/skeleton` only through its public entry point. `test/reuse.test.ts` reads every source file of the app and fails on a deep import, such as a path into `skeleton/src`, on an import of another app, and on a source folder that has the name of a skeleton engine module.

Three files in `src/web/` sit close to the engine, so here is what each one does:

- `flow.ts` decides what to show next. The skeleton planner picks the required questions. After those, it runs the same sequence as the skeleton's command line interview: the details of each plot, "another plot?", workers, pests, inputs, then the other optional questions. It is a pure function, so the browser can redraw from a saved session. It adds no rules.
- `turn.ts` hands one reply to the skeleton's extractor with this app's prompt and returns the new session.
- `sha256-shim.ts` is a small browser stand-in for `node:crypto`, so the skeleton can compute the approval hash in the browser. It gives the same hash as Node. A test compares the two.

## Cross-field checks

The model proposes values. Code decides what is kept. Besides the skeleton's usual checks (exact quote, known field, conflicts), the schema holds these rules:

- **Hours.** Each worker's hours must be above 0 and at most 14. A value outside that range is not stored, and the bot asks again.
- **Harvest needs a unit.** An amount without a unit stays incomplete, and the bot asks "in what unit?". A unit without an amount is flagged the same way. Units are a fixed list, such as kg, lb, quintal, sack and box. The app does not convert between units.
- **Inputs need a unit.** The same rule applies to the amount of an input.
- **Date.** The report date must be a real calendar date. The start screen does not accept a day after today, and the prompt tells the model never to store a future date. The schema itself does not check for a future date.
- **Spoken dates.** "Yesterday" is turned into a full date from the device date. It stays proposed until the farmer confirms it.
- **Plots.** A pest or an input names a plot. The prompt tells the model to use the plots already named. This is a prompt rule, not a schema rule, because JSON Schema cannot compare against items of another array. A name that matches no visited plot is kept as the farmer said it, and the review screen shows it.
- **Conflicts.** If the farmer gives two different values for the same fact (40 kg of cacao, later "it was 50 kilos"), nothing is overwritten. The bot shows both and asks which one is right.
- **Vague answers.** "A few sacks" becomes a concrete proposal with a stated assumption. "A lot" gets no number: the bot asks for one. The app never invents an amount, a severity, a pest name or a weather detail.

The summary is built by code from the stored answers, not written by the model. When the farmer approves, the app saves a hash of that summary. Every export rebuilds the summary and compares the hash. If an answer changed after approval, or nothing was approved, the export is refused.

## Voice input

Voice is only a way to fill the text box. The interview sees text, the same as if the farmer had typed it.

- The app uses the browser's speech recognition. It tries `es-PA` first, then `es-419`, then plain `es`. If none works, it falls back to typing. For English it uses `en-US`. The tag in use is shown while the microphone is on.
- The farmer taps the microphone, speaks, and taps again. The words appear in the text box as they are heard.
- The farmer reads the text and fixes mistakes, which matter for words like "monilia" or "quintal". **Nothing is sent until the farmer taps Send.** A correction typed while the microphone is on wins over later speech.
- If the browser has no speech recognition, the microphone is blocked, there is no microphone, or the connection drops, the microphone button turns off. A short notice in plain language says why and says to type. The text box keeps working.
- The app does not record, keep or upload audio. It never sends audio to its own server. Only the text the farmer reviewed and sent goes to the server. One thing is outside the app's control: the browser turns speech into text with its own speech service, and some browsers (Chrome, for example) may send the sound to the maker of the browser. The screen says this in plain words next to the microphone.

## Privacy

- The interview is saved in the browser's `localStorage`. The server stores no answers.
- Each turn, the browser sends the session and the new reply to one API route. The server reads the reply once, asks the model what it says, sends back the updated session, and keeps nothing.
- Nothing is logged with answer text. On a failure the server logs the error class, never a reply or a value.
- Worker names are marked sensitive in the schema.
- Starting a new interview, or clearing the browser's site data, removes the saved session.

## The samples

`samples/` holds two finished interviews, in plain data. Everything in them is made up: the farm, the plots, the workers (Teodoro, Rosalba and Ismael) and the dates. No real farm, place or person is named.

- `dia-de-cosecha.sample.json`: in Spanish, report date 2026-11-18. Two plots, two crops on the first plot, one disease, three workers, one input, one problem and two next actions. Four fields are skipped.
- `rainy-day.sample.json`: in English, report date 2026-11-19. It is told the day after, so "yesterday" is stored as a full date. Heavy rain, no harvest, no pests, no inputs.
- `finca-sample.design.md`: notes on the fictional farm and the two samples.
- `build-session.ts`: replays a sample into a session with the skeleton's own transitions. It stops before approval and writes no hash. The hash is computed by the skeleton when a test approves the session.

## Run it locally

You need Node 20 or newer. From the repository root:

```
npm install
```

Create `apps/finca-report/.env.local`:

```
MODEL_PROVIDER=anthropic
ANTHROPIC_API_KEY=your-key-here
```

Then start the app:

```
npm run dev -w @totophetbot/finca-report
```

Never commit `.env.local`. To use Amazon Bedrock, or to change the model or the request limits, see [docs/model-providers.md](../../docs/model-providers.md). Keys belong in `.env.local` or the host's environment, never in code.

## Tests

```
npm test -w @totophetbot/finca-report
```

The tests use a scripted fake model and a fake speech recognizer. They need no network, no microphone and no credentials. They cover the schema rules, the prompts, the voice logic, the exports (with property-based tests), the samples, the web skin logic and the reuse rules.

## Built with Kiro

This app was built with [Kiro](https://kiro.dev), spec first. All 7 tasks of the spec are done, and Kiro CLI agents built the whole app, task by task. The requirements, design and task list are in [`.kiro/specs/finca-report`](../../.kiro/specs/finca-report).

Built for Kiroween 2026. Categories: Skeleton Crew, and the bonus category Best Kiro Crew App. MIT license.
