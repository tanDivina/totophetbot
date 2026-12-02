# tour-onboarding

A bilingual interview that turns a small tour operator's answers into a booking-ready listing.

Live demo: https://totophetbot-tour.vercel.app

This is one of the apps built on the [Tot op het Bot](../../README.md) skeleton. It is a schema, prompts, export templates and a small web skin. The interview engine is the skeleton's.

## What it does

Many small tour operators run their business on WhatsApp. They have never written down their meeting point, group size and cancellation rules in one place. This app asks for all of it.

- The operator picks English or Spanish. They can answer in either language, or mix them.
- The bot asks a few questions at a time, on a phone-sized screen. The operator can skip a question, go back and change an answer.
- It asks about the business (name, contact, languages, payment methods). Then it asks about each tour: name, description, duration, days, start times, meeting point, pickup, price, children, group size, what is included, what to bring, fitness notes, weather and cancellation. It asks "is there another tour?" until the operator says no.
- At the end the operator reads a summary and approves it.

After approval the app gives four exports, all built by code from the approved answers:

- **JSON**: the approved record.
- **Markdown**: one listing per tour, for a website or a booking site.
- **WhatsApp text**: plain text per tour, with a copy button. No Markdown signs, so it pastes cleanly into a chat.
- **schema.org JSON-LD**: one `TouristTrip` per tour, for search engines.

Fixed words in the exports (headings, weekday names, number formats) follow the chosen language. The operator's own text, such as a description or a cancellation policy, stays in the language they wrote it in. The app does not translate it.

## How it reuses the skeleton

The skeleton does the interview: it reads the schema, picks the next questions, checks every value, builds the summary and guards the export. This app only brings its own material.

Written for this app:

| What | Where |
|---|---|
| Schema, with English and Spanish questions and the group size, price, currency and time rules | `schema.json` |
| Prompts for the extractor (English and Spanish) and the framing of each question | `src/prompts/` |
| Labels and fixed phrases in both languages | `src/labels.ts` |
| Export templates: JSON, Markdown, WhatsApp text, JSON-LD | `src/export/` |
| Web skin: screens, interface text, browser storage, the one API route | `app/`, `src/web/`, `next.config.mjs` |

Also in the folder: `samples/` (the sample operator) and `test/`.

**No engine code was added.** Nothing in this app is a copy or a change of a skeleton module, and the app imports `@totophetbot/skeleton` only through its public entry point. Three files in `src/web/` sit close to the engine, so here is what each one does:

- `flow.ts` runs the same question sequence as the skeleton's command line interview (planner questions first, then optional details, then "another tour?"). It lets the browser redraw from a saved session. It calls the skeleton's planner and adds no rules.
- `turn.ts` hands one reply to the skeleton's extractor with this app's prompt and returns the new session.
- `sha256-shim.ts` is a small browser stand-in for `node:crypto`, so the skeleton can compute the approval hash in the browser. It gives the same hash as Node. A test compares the two.

Two tests show the reuse:

- `test/sample-cli.test.ts` runs the skeleton's own command line interview on `schema.json` with the fake model provider and the sample answers. No web skin, no network. It reaches approval and exports files that match the ones in `samples/cli-run/`.
- `test/web-strings.test.ts` checks that no app source imports the skeleton by a deep path.

## How values are checked

The model proposes values. Code decides what is kept. Each proposed value goes through these checks:

- **Quote.** The model must give the exact words the person used. If those words are not in the reply, the value is dropped. Case and spacing are ignored.
- **Schema.** The value must fit the schema: a positive price, a three-letter currency code, times like `06:30`, a maximum group that is not smaller than the minimum.
- **Conflict.** If the person already confirmed a field and now gives a different value (maximum group 8, later "we can take 10"), nothing is overwritten. The bot shows both and asks which one is right.
- **Vague answers.** "Early morning" or "about two hours" becomes a concrete proposal, such as `06:00` or 120 minutes. It stays proposed, and the person confirms it or gives another value. The app does not guess a price from "cheap" or a group size from "small group". It asks for a number.
- **Policies.** The app never writes a weather, cancellation or children's policy from what is usual in the trade. If the person skips one, it is left out of every export.

The summary is built by code from the stored answers, not written by the model. When the person approves, the app saves a hash of that summary. Every export rebuilds the summary and compares the hash. If the answers changed after approval, or were never approved, the export is refused.

## Privacy

- The interview is saved in the browser's `localStorage`. The server stores no answers.
- Each turn, the browser sends the session and the new reply to one API route. The server reads the reply once, asks the model what it says, sends back the updated session, and keeps nothing.
- Nothing is logged with answer text. On a failure the server logs the error class or a short provider label, never a reply or a value.
- Clearing the browser's site data, or starting a new interview, removes the saved session.

## The sample

`samples/` holds a fictional operator, Sendero Verde Tours, with two tours. One tour is answered in English and one in Spanish. The second tour skips the fitness question, so you can see a skipped field is left out. The phone number is fake and the email and website use `example.com`.

- `sendero-verde.data.json`: the answers.
- `sendero-verde.session.json`: an approved session.
- `sendero-verde.script.json` and `sendero-verde.replies.txt`: the scripted model and the replies for the command line run.
- `cli-run/`: the JSON and Markdown that run produces.
- `make-exports.ts`: writes all four exports from the approved session.

## Run it locally

From the repository root:

```
npm install
```

Create `apps/tour-onboarding/.env.local`:

```
MODEL_PROVIDER=anthropic
ANTHROPIC_API_KEY=your-key-here
```

Then start the app:

```
npm run dev -w @totophetbot/tour-onboarding
```

To use Amazon Bedrock, or to change the model or the request limits, see [docs/model-providers.md](../../docs/model-providers.md). Keys belong in `.env.local` or the host's environment, never in code.

## Tests

```
npm test -w @totophetbot/tour-onboarding
```

The tests use a scripted fake model. They need no network and no credentials.

## Built with Kiro

This app was built with [Kiro](https://kiro.dev), spec first. The requirements, design and task list are in [`.kiro/specs/tour-onboarding`](../../.kiro/specs/tour-onboarding).

Built for Kiroween 2026, Skeleton Crew category. MIT license.
