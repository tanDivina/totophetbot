# abuela

**App 4 of 5.** Abuela interviews a grandparent or relative, in English or Spanish, about one family recipe and the story behind it. It keeps the person's own words for amounts ("un puñito"), proposes a concrete value when an amount is vague, and lets the person confirm it. A printable recipe card is then built by code from the approved answers.

Live demo: https://totophetbot-abuela.vercel.app

It is built on `skeleton/` and uses only its public exports. The core (spec tasks 1 to 8) was built in the Kiro IDE. The web skin (spec tasks 9.1 and 9.2) was written afterwards by a Kiro CLI agent.

## No engine code in `skeleton/`

No engine code was added to `skeleton/`. This app adds a schema, prompts, labels, start and extraction wiring, exporters, a web skin, samples and tests. Nothing under `skeleton/` was created or edited to build the app. The only later changes to `skeleton/` are the two bug fixes in `extract()` described under "Bugs found by testing the live app" below.

## Files and directories written for this app

- `package.json`: package `@totophetbot/abuela`, depends on `@totophetbot/skeleton`, Next.js and React. Scripts: `dev`, `build`, `start`, `test` (`vitest`) and `typecheck`.
- `schema.json`: the recipe schema with `en` and `es` questions, examples, and `sensitive` on `story` and `taughtBy`.
- `README.md`: this file.
- `src/`
  - `index.ts`: public exports of the app.
  - `start.ts`: language gate and provider creation through `createProviderFromEnv()`.
  - `language.ts`: language choice helpers.
  - `labels.ts`: field labels and fixed phrases, one table per language.
  - `extraction.ts`: builds the extraction prompt for the chosen language and runs the skeleton extractor.
  - `prompts/en.ts`, `prompts/es.ts`: English and Spanish extraction prompt text.
  - `export/guard.ts`: `approvedRecord`, a wrapper around the skeleton's `requireApproved`.
  - `export/card.ts`: builds the Markdown recipe card from fixed templates.
  - `export/json.ts`: writes the approved record as JSON.
  - `web/`: the logic of the web skin, all plain functions that the tests call directly.
    - `schema.ts`: loads `schema.json` for the browser and the server route.
    - `turn.ts`, `limits.ts`: the one server operation (read a reply, ask the model, return the new session) and the request size limits.
    - `api.ts`: the browser side of `POST /api/turn`.
    - `storage.ts`, `browser.ts`: save and resume in `localStorage`, the storage error path, copy and download helpers.
    - `flow.ts`: which question comes next (planner questions, optional details, "another ingredient?", review).
    - `questions.ts`, `fields.ts`: the words of each question and the names of the fields, in both languages.
    - `amounts.ts`: groups a proposed amount and unit of one ingredient into one card next to the person's own words.
    - `rows.ts`: the answers grouped as the dish, each ingredient and the rest.
    - `exports.ts`, `card-view.ts`: builds both exports, and reads the card Markdown into blocks the page draws as plain text.
    - `strings.ts`: the fixed words of the interface, one table per language.
    - `sha256-shim.ts`: a browser stand-in for `node:crypto`, so the skeleton can compute the approval hash in the browser.
- `app/`: the Next.js App Router skin. `layout.tsx`, `page.tsx`, `globals.css`, `api/turn/route.ts` and `_components/`.
- `next.config.mjs`, `next-env.d.ts`, `tsconfig.json`: Next.js settings, copied from the tour app.
- `samples/`: a fictional family recipe.
  - `abuela-lola.data.json`: the sample approved record.
  - `abuela-lola.replies.txt`: the sample replies.
  - `abuela-lola.script.json`: the scripted Fake_Provider responses.
- `test/`
  - `schema.test.ts`, `labels.test.ts`, `start.test.ts`, `extract.test.ts`
  - `export.test.ts`, `json-roundtrip.test.ts`
  - `export.property.test.ts`: the single property-based test.
  - `reuse.test.ts`: the import scan (public entry point only), the README em dash check and the `skeleton/` diff check.
  - `web-*.test.ts`: the web logic: storage, request shaping, the turn operation, the route, the question flow, amounts, the card view, exports, strings and copy rules, the Next config and the SHA-256 shim.
  - `helpers/approved.ts`: builds approved sessions through the skeleton's transitions.

## The web skin

The web skin is the tour app's pattern, pointed at abuela's schema, prompts, labels and exporters. It has three screens on one page.

1. **Language pick.** English or Spanish. Nothing is asked before a language is chosen. The language can be switched later from the header.
2. **Interview.** Up to three questions at a time, a reply box at the bottom of the screen, and one tap to skip a question. A proposed amount and unit are shown in one card, next to the exact words the person used. For "un puñito" the card shows `Sus palabras: "un puñito"` and `Lo entendí como: 2 cucharadas`. Nothing is confirmed until the person taps the confirm button.
3. **Review.** The summary is built by code from the stored answers, and every row has a Change button. Nothing is exported before the person taps Approve. After approval the recipe card appears as readable text, with Copy and Download for the Markdown, and a second card with the JSON. If an answer changes, the approval is dropped and both exports go away until the person approves again.

The look is its own: cream paper, dark brown text, one terracotta accent, serif headings. It is built for 320 to 480 px wide phones, with no horizontal scroll and touch targets of at least 44 px. Icons are drawn in `app/_components/Icons.tsx`. There is no icon set and no emoji.

### Privacy and limits

- The interview is saved in the browser after every answer and restored on reload. The server keeps no answers.
- If the browser cannot save (storage blocked or full), the page shows a message that the answers cannot be saved. The answers stay in memory for the open page, and both exports still work.
- `POST /api/turn` is the only route. It reads one reply, asks the model, returns the new session, and keeps nothing. The model provider comes only from `createProviderFromEnv(process.env)`.
- The route has the same limits as the other apps: `MAX_TURNS` per session (default 40) and `RATE_LIMIT_PER_MINUTE` per client IP (default 20). See [docs/model-providers.md](../../docs/model-providers.md).
- On a failure the server logs the error class or a fixed label, never a reply or a value.

## Run the web app

From the repository root:

```
npm install
```

Create `apps/abuela/.env.local`:

```
MODEL_PROVIDER=anthropic
ANTHROPIC_API_KEY=your-key-here
```

Then start the app:

```
npm run dev -w @totophetbot/abuela
```

To build and serve it as on a host:

```
npm run build -w @totophetbot/abuela
npm run start -w @totophetbot/abuela
```

To use Amazon Bedrock, or to change the model or the request limits, see [docs/model-providers.md](../../docs/model-providers.md). Keys belong in `.env.local` or the host's environment, never in code.

To deploy on Vercel, make a project for `apps/abuela` the same way as for the tour app, and set the same environment variables in the project settings.

## Reuse proof

- Every import of skeleton code uses the package name `@totophetbot/skeleton`. No file in `src/`, `app/` or `test/` imports from a path inside `skeleton/`.
- To see what changed in `skeleton/` since the abuela work began, run `git diff --name-only <commit before the abuela work> -- skeleton/` from the repository root. Only the two `extract()` bug fixes should show up, and no file that was added for abuela.

## Tests

Run `npm test` in this directory. Every test uses the Fake_Provider and needs no network. To check the types, run `npm run typecheck`.

## Bugs found by testing the live app

Testing the live app found two crashes in the skeleton's `extract()`. One happened when the model skipped a field, the other when the model proposed an invalid value, both for an array item (an ingredient) that the session did not hold yet. The unit tests had not covered either case. Kiro CLI agents fixed both in `skeleton/`, with regression tests (commit `057aa47` and the one after it). These fixes belong to the skeleton and help every app. They are not abuela engine code.

## Built with Kiro

The requirements, design and task list are in [`.kiro/specs/abuela`](../../.kiro/specs/abuela). Spec tasks 1 to 8 (the core) were built in the Kiro IDE. Spec tasks 9.1 and 9.2 (the web skin) were written by a Kiro CLI agent. See [docs/kiro-usage.md](../../docs/kiro-usage.md).

Built for Kiroween 2026. Categories: Skeleton Crew, and the bonus category Best Kiro Crew App. MIT license.
