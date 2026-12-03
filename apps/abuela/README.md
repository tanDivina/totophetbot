# abuela

Abuela interviews a grandparent or relative, in English or Spanish, about one family recipe and the story behind it. It keeps the person's own words for amounts ("un puñito"), proposes a concrete value when an amount is vague, and lets the person confirm it. A printable recipe card is then built by code from the approved answers.

It is built on `skeleton/` and uses only its public exports.

## No engine code in `skeleton/`

No engine code was added to `skeleton/`. This app adds a schema, prompts, labels, start and extraction wiring, exporters, samples and tests. Nothing under `skeleton/` was created or edited for it.

## Files and directories written for this app

- `package.json`: package `@totophetbot/abuela`, depends on `@totophetbot/skeleton`, tests run with `vitest`.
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
- `samples/`: a fictional family recipe.
  - `abuela-lola.data.json`: the sample approved record.
  - `abuela-lola.replies.txt`: the sample replies.
  - `abuela-lola.script.json`: the scripted Fake_Provider responses.
- `test/`
  - `schema.test.ts`, `labels.test.ts`, `start.test.ts`, `extract.test.ts`
  - `export.test.ts`, `json-roundtrip.test.ts`
  - `export.property.test.ts`: the single property-based test.
  - `reuse.test.ts`: the import scan (public entry point only), the README em dash check and the `skeleton/` diff check.
  - `helpers/approved.ts`: builds approved sessions through the skeleton's transitions.

There is no `app/` directory. The optional web skin has not been built.

## Reuse proof

- Every import of skeleton code uses the package name `@totophetbot/skeleton`. No file in `src/` or `test/` imports from a path inside `skeleton/`.
- To check that `skeleton/` is unchanged, run `git diff --name-only <commit before the abuela work> -- skeleton/` from the repository root. The output is empty. Untracked files are checked with `git status --short skeleton/`, which is also empty.

## Tests

Run `npm test` in this directory. Every test uses the Fake_Provider and needs no network.
