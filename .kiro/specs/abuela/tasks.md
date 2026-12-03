# Implementation Plan: abuela

## Overview

Abuela is a schema, prompts, labels and code-built exporters on top of the skeleton's public exports, written in TypeScript like `apps/tour-onboarding/`. No engine code is added and nothing under `skeleton/` changes. Every test uses the Fake_Provider and needs no network. The web skin comes last and is optional.

## Tasks

- [x] 1. Schema and its load test
  - [x] 1.1 Create `apps/abuela/package.json` and `apps/abuela/schema.json`
    - Model `package.json` on `apps/tour-onboarding/package.json`: name `@totophetbot/abuela`, dependency on `@totophetbot/skeleton`, dev dependencies `vitest` and `fast-check`
    - Define the ten `recipe` fields, the Ingredient object (`name` required, `amount`, `unit`, `original_words` as strings), `ingredients` and `steps` with `minItems: 1`, `servings` as integer with `minimum: 1`
    - Add `x-interview` questions in `en` and `es` on every leaf field, examples such as "a handful" and "un puñito" on `amount`, and `sensitive: true` on `story` and `taughtBy`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.7_

  - [x] 1.2 Write `test/schema.test.ts`
    - Load `schema.json` through the skeleton and assert it succeeds and returns at least one field
    - Assert a complete record and a minimal all-skipped record are accepted, and every leaf field has an `en` and an `es` question
    - _Requirements: 2.6, 9.3_

- [x] 2. Prompts and labels
  - [x] 2.1 Write the English and Spanish extraction prompts in `apps/abuela/src/prompts/`
    - State the chosen language, allow replies in English, Spanish or a mix, copy quotes exactly and never translate
    - Instruct the model to copy the amount phrase into `original_words` and to propose `amount` and `unit` for confirmation when the phrase is vague
    - _Requirements: 1.4, 1.5, 3.1, 4.1, 4.2, 4.5_

  - [x] 2.2 Write `apps/abuela/src/labels.ts` and its test
    - One label table per language (en, es) for headings, field labels and fixed phrases, including the error messages for provider not configured, answer not saved, approval required and record changed since approval
    - Test that both tables have identical keys
    - _Requirements: 1.1, 1.4, 1.7, 3.8, 5.5, 5.6, 6.3_

  - [x] 2.3 Write the provider and language wiring in `apps/abuela/src/`
    - Create the provider only with `createProviderFromEnv()`, keep the language chosen when it fails, and do not start the interview until a language is picked
    - _Requirements: 1.1, 1.2, 1.3, 1.6, 1.7_

- [x] 3. Fake-provider tests
  - [x] 3.1 Write `test/extract.test.ts` case for "un puñito"
    - Script the Fake_Provider with a Spanish reply containing "un puñito"
    - Assert the Ingredient `original_words` equals "un puñito" exactly, including "ñ", with no case or whitespace change, and that it is treated as a vague amount
    - _Requirements: 4.1, 4.5, 9.1, 9.4_

  - [x] 3.2 Add the vague-amount case to `test/extract.test.ts`
    - Assert a vague amount produces a proposed `amount` and `unit` that stay unconfirmed after a non-confirming reply and after a reply that is neither confirmation nor rejection
    - Assert confirming sets `amount` and `unit` and leaves `original_words` unchanged, and that rejecting with a new value proposes it again as unconfirmed
    - _Requirements: 4.2, 4.3, 4.6, 4.7, 4.8, 9.1, 9.5_

- [x] 4. Card builder, JSON exporter and export guard
  - [x] 4.1 Create `apps/abuela/src/export/guard.ts`
    - Export `approvedRecord(session, schema)` wrapping the skeleton's `requireApproved` and re-export `ExportError`
    - Do not modify the session when the guard throws
    - _Requirements: 5.5, 5.6, 6.2, 7.4_

  - [x] 4.2 Create the card builder in `apps/abuela/src/export/card.ts`
    - Build the Recipe_Card as Markdown from fixed templates and `labels.ts`, in the session language, with no model call
    - Write confirmed values verbatim, show `original_words` and the confirmed `amount` and `unit` on the same line when they differ, and omit skipped, empty or whitespace-only fields together with their headings
    - Write no em dash (U+2014) in template text
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8_

  - [x] 4.3 Create the JSON exporter in `apps/abuela/src/export/json.ts`
    - Write the Approved_Record as a UTF-8 JSON document with two-space indent and a trailing newline, adding no fields beyond the schema
    - _Requirements: 7.1, 7.2, 7.4_

  - [x] 4.4 Write `test/export.test.ts` and `test/json-roundtrip.test.ts` with a shared approved-session helper in `test/helpers/`
    - Card cases: filled, skipped and whitespace-only fields, the ingredient line with differing `original_words`, no U+2014 in template strings or rendered output, session language headings
    - Guard cases: `ExportError` for an unapproved session and for a record changed since approval, record left unchanged
    - JSON cases: output validates against the schema, no extra fields, and an example-based round trip that deep-equals a sample record including list order
    - _Requirements: 5.5, 5.6, 6.2, 6.3, 6.4, 6.5, 6.6, 6.8, 7.1, 7.2, 7.3, 7.4_

- [x] 5. Property test
  - [x] 5.1 Write `test/export.property.test.ts` with the single fast-check property
    - **Property 1: Card field presence matches confirmation status**
    - Generate approved sessions through the skeleton's transitions, choosing a confirmed value or a skip for each field, and run at least 100 runs
    - Assert every confirmed field's value appears in the Recipe_Card and no skipped field's label or heading appears
    - This is the only property-based test in the app
    - **Validates: Requirements 6.4, 6.6, 9.6**

- [x] 6. Sample data, README and root README entry
  - [x] 6.1 Create fictional sample data in `apps/abuela/samples/`
    - One fictional family and recipe with a Spanish "un puñito" amount, and a scripted Fake_Provider reply file
    - No real name, address, phone number or email
    - _Requirements: 9.7_

  - [x] 6.2 Write `apps/abuela/README.md`
    - List every file and directory written for the app, state that no engine code was added to `skeleton/`, and give the reuse proof
    - Contain no em dash (U+2014)
    - _Requirements: 8.3, 8.4_

  - [x] 6.3 Add abuela to the built apps list in the root `README.md`
    - One small edit, only now that the app exists, matching how `tour-onboarding` and `finca-report` are listed
    - _Requirements: 8.3_

- [x] 7. Reuse scan and skeleton diff check
  - [x] 7.1 Write `test/reuse.test.ts` import scan
    - Walk `apps/abuela/{src,app,test}` and fail, naming each file, on any import that resolves inside `skeleton/` other than the public entry point
    - Add a check that `apps/abuela/README.md` contains no U+2014
    - Model it on `apps/finca-report/test/reuse.test.ts`
    - _Requirements: 8.1, 8.4, 8.5_

  - [x] 7.2 Add the `skeleton/` diff check to `test/reuse.test.ts`
    - Run `git diff --name-only` for `skeleton/` against the commit before the abuela work, and fail naming each changed path, without changing any file
    - _Requirements: 8.2, 8.5_

- [x] 8. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8.1 Fix the typecheck in `apps/abuela`: in `test/json-roundtrip.test.ts`, import `ExportError` from `@totophetbot/skeleton` instead of `../src/export/json.js` (json.ts does not export it), and fix the `buildRecord(session, schema)` call, since `buildRecord` takes one argument. Add `apps/abuela/tsconfig.json` modeled on the other apps' tsconfig files, and a `"typecheck": "tsc --noEmit"` script to `apps/abuela/package.json`. Run the typecheck and the full test suite, and fix any further type errors in abuela files only. No engine code in `skeleton/`, no web skin. _Requirements: 8.1, 8.2, 9.1_

- [ ] 9. Web skin (optional, only after requirements 1 to 9 are met)
  - [ ]* 9.1 Copy the Next.js App Router app from `apps/tour-onboarding/` into `apps/abuela/app/`
    - Re-point it at the abuela schema, prompts, labels and `src/export`
    - Three screens: language pick, interview, review with Markdown and JSON export
    - Mobile-first from 320 px to 480 px with no horizontal scroll, touch targets of at least 44 by 44 CSS pixels, no stock icon sets and no emoji icons
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.9, 10.10_

  - [ ]* 9.2 Add browser session storage and the storage error path
    - Save the session after each answer and restore it on reload, with no server-side persistence or answer logging
    - When storage is unavailable or full, show an error, keep answers in memory and still allow both exports
    - _Requirements: 10.6, 10.7, 10.8_

- [x] 10. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped
- Each task references specific requirements for traceability
- Exactly one property-based test exists (task 5.1); all other tests are example-based
- No task adds or edits files under `skeleton/`; a gap in the public API is a skeleton bug fixed separately with its own tests

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "2.2", "4.1"] },
    { "id": 2, "tasks": ["2.3", "3.1", "4.2", "4.3"] },
    { "id": 3, "tasks": ["3.2", "4.4"] },
    { "id": 4, "tasks": ["5.1", "6.1"] },
    { "id": 5, "tasks": ["6.2"] },
    { "id": 6, "tasks": ["6.3", "7.1"] },
    { "id": 7, "tasks": ["7.2"] },
    { "id": 8, "tasks": ["9.1"] },
    { "id": 9, "tasks": ["9.2"] },
    { "id": 10, "tasks": ["8.1"] }
  ]
}
```
