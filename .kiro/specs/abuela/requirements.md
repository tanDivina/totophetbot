# Requirements Document

## Introduction

Abuela is an app built on the Tot op het Bot skeleton (`skeleton/src/index.ts`, public exports only). It interviews a grandparent or relative, in English or Spanish, about one family recipe and the story behind it, and turns the answers into a printable recipe card. Family recipes are often never written down, and the amounts are things like "un puñito". The interviewer keeps the person's own words, proposes a concrete value for vague amounts, and lets the person confirm it.

Abuela is part of the December 4 2026 submission as a stretch app. It is built in the Kiro IDE to compare that workflow with the CLI and Crew. The root README will list it as built once it exists.

Abuela reuses the skeleton the same way `apps/tour-onboarding/` does: a schema, prompts and exporters only, with no new engine code. If something cannot be done through the public API, that is a skeleton bug and gets fixed in `skeleton/` with tests. The web skin is optional and comes last.

## Glossary

- **Abuela_App**: The app in `apps/abuela/` that runs the recipe interview and builds the exports.
- **Skeleton**: The `@totophetbot/skeleton` library, used only through its public exports.
- **Interviewer**: The skeleton interview session, running with the Abuela_App schema and prompts.
- **Person**: The grandparent or relative being interviewed.
- **Schema**: The JSON Schema (draft 2020-12) at `apps/abuela/schema.json`, with the `x-interview` extension.
- **Record**: The stored answers for one recipe.
- **Approved_Record**: The Record after the Person approved the code-built summary.
- **Ingredient**: An object in the Record with `name`, `amount`, `unit` and `original_words`.
- **Original_Words**: The exact words the Person used for an ingredient amount, for example "un puñito".
- **Vague_Amount**: An amount without a measurable quantity, for example "a handful" or "un puñito".
- **Recipe_Card**: The printable Markdown document built by code from the Approved_Record.
- **Card_Builder**: The code in the Abuela_App that builds the Recipe_Card.
- **JSON_Exporter**: The code that writes the Approved_Record as JSON.
- **Fake_Provider**: The scripted fake model provider from the Skeleton, used in all tests.
- **Web_Skin**: The optional Next.js web interface copied from `apps/tour-onboarding/`.

## Requirements

### Requirement 1: Language and provider

**User Story:** As a grandparent, I want to answer in Spanish or English, so that I can tell the recipe in the language I know it in.

#### Acceptance Criteria

1. WHEN a session starts, THE Abuela_App SHALL display a language selection offering exactly two options, English and Spanish, before the Interviewer asks the first question.
2. WHEN the Person selects a language, THE Abuela_App SHALL store that language as the chosen language for the rest of the session and SHALL begin the interview.
3. IF the Person has not selected a language, THEN THE Abuela_App SHALL keep the interview from starting and SHALL keep the language selection displayed.
4. WHILE a language is chosen, THE Interviewer SHALL write every question and the summary in the chosen language.
5. WHEN the Person replies in a language other than the chosen one, THE Interviewer SHALL accept the reply, SHALL NOT display an error or a request to switch language, and SHALL continue the interview in the chosen language.
6. THE Abuela_App SHALL create its model provider with `createProviderFromEnv()` and SHALL NOT select a provider in its own code.
7. IF `createProviderFromEnv()` fails to return a provider, THEN THE Abuela_App SHALL display an error message indicating that the model provider is not configured, SHALL NOT start the interview, and SHALL keep the chosen language.

### Requirement 2: Schema

**User Story:** As a grandparent, I want to be asked about the dish, the people and the story, so that the card holds more than a list of ingredients.

#### Acceptance Criteria

1. THE Schema SHALL define these ten fields, each with a name and a type: dish name (string), who taught the dish (string), when it was taught (string), servings, ingredients, steps, the memory or story (string), when the dish was made (string), tips (string), and photo caption (string).
2. THE Schema SHALL define each Ingredient as an object with `name`, `amount`, `unit` and `original_words` (all strings), and SHALL require `name`.
3. THE Schema SHALL define ingredients as an array of at least 1 Ingredient object.
4. THE Schema SHALL define steps as an ordered array of at least 1 string.
5. THE Schema SHALL set `x-interview` sensitivity on the story field and on the who-taught-it field.
6. WHEN the Skeleton loads the Schema, THE Abuela_App SHALL pass Ajv validation of the Schema as a JSON Schema 2020-12 document with zero validation errors.
7. THE Schema SHALL set servings to an integer of at least 1.

### Requirement 3: Honest, skippable interview

**User Story:** As a grandparent, I want to skip a question or change an answer, so that I only share what I choose to share.

#### Acceptance Criteria

1. WHEN the Interviewer records an answer in a field, THE Interviewer SHALL derive the field value only from text the Person provided in the current session, and SHALL NOT add any word, name, date, quantity, or fact that the Person did not state.
2. IF the Person gives no answer to a question, or the Person skips the question, THEN THE Interviewer SHALL leave the corresponding field empty, SHALL NOT insert placeholder or inferred text, and SHALL mark the field as unanswered.
3. WHEN the Person skips a question, THE Interviewer SHALL accept the skip with a single action (one tap, click, or short phrase), SHALL NOT ask the Person to justify the skip, SHALL NOT re-ask the same question in the same session unless the Person asks for it, and SHALL move on to the next question.
4. THE Interviewer SHALL allow the Person to skip every question, including questions about the story and about who taught the dish, and SHALL allow the interview to finish with all fields empty.
5. WHEN the Person asks to change an earlier answer, THE Interviewer SHALL show the previous answer, SHALL let the Person replace it or clear it, and SHALL update the field with the new text, without discarding other answers.
6. WHEN the Interviewer presents questions, THE Interviewer SHALL show no more than 3 questions at a time.
7. THE Abuela_App SHALL keep answer text in the session only, SHALL discard it when the session ends, and SHALL NOT write answer text to logs.
8. IF the Interviewer cannot save or update an answer, THEN THE Interviewer SHALL show an error message stating that the answer was not saved, and SHALL keep the previous value of the field unchanged.

### Requirement 4: Ingredients and vague amounts

**User Story:** As a grandparent, I want my own words for an amount to be kept, so that the card still sounds like me.

#### Acceptance Criteria

1. WHEN the Person states an ingredient amount, THE Interviewer SHALL store the exact words the Person used in `original_words`, preserving the original language, spelling, accents and diacritics.
2. WHEN the Person gives a Vague_Amount, THE Interviewer SHALL propose one concrete `amount` and one `unit` and ask the Person to confirm, as in Skeleton requirement 4.5.
3. WHEN the Person confirms a proposed value, THE Interviewer SHALL set `amount` and `unit` to the confirmed values, mark them as confirmed, and keep `original_words` unchanged.
4. WHEN the Person gives two different values for the same fact in one interview, THE Interviewer SHALL mark the field as a conflict, keep both values, and ask the Person which one is right, as in Skeleton requirement 4.3.
5. WHEN the Person replies in Spanish with "un puñito", THE Interviewer SHALL store "un puñito" as `original_words`, without translating it, and SHALL treat it as a Vague_Amount.
6. IF the Person does not confirm a proposed value, THEN THE Interviewer SHALL leave `amount` and `unit` unconfirmed, keep `original_words` unchanged, and not present the proposed value as confirmed.
7. IF the Person rejects a proposed value and gives a different amount or unit, THEN THE Interviewer SHALL propose the new value for confirmation, and `amount` and `unit` SHALL stay unconfirmed until the Person confirms.
8. IF the Person's reply to a proposed value is neither a confirmation nor a rejection, THEN THE Interviewer SHALL keep `amount` and `unit` unconfirmed while the reply is neither a confirmation nor a rejection, and the normal propose-and-confirm loop SHALL ask again.

### Requirement 5: Approval

**User Story:** As a grandparent, I want to read and approve what will go on the card, so that nothing is added that I did not say.

#### Acceptance Criteria

1. WHEN every required field of the Record is either filled or skipped, THE Abuela_App SHALL show a summary in the session language, built by code from the stored answers, that lists every filled field with its stored value and lists each skipped field as skipped, with no text written by a model.
2. WHEN the Person approves the summary, THE Abuela_App SHALL create the Approved_Record as a copy of the Record exactly as shown in the summary.
3. WHEN the Person declines to approve the summary, THE Abuela_App SHALL NOT create the Approved_Record and SHALL let the Person go back and change an answer, as in Requirement 3.5.
4. IF the Record changes after the summary was shown and before the Person approves, THEN THE Abuela_App SHALL discard that summary and show a new summary built from the changed Record before accepting approval.
5. IF the Record changes after the Approved_Record was created, THEN THE Abuela_App SHALL refuse to export, as in Skeleton requirement 5.2, SHALL show an error indicating that the Record changed since approval, and SHALL keep the Record and the earlier Approved_Record unchanged.
6. IF the Person has not approved the current summary, THEN THE Abuela_App SHALL refuse every export request, show an error indicating that approval is required, and SHALL keep the Record unchanged.

### Requirement 6: Recipe card export

**User Story:** As a relative, I want a printable recipe card, so that the family can keep it.

#### Acceptance Criteria

1. WHEN export is requested for an Approved_Record, THE Card_Builder SHALL build the Recipe_Card as a single Markdown document by code, with no calls to a model.
2. IF export is requested for a record that is not an Approved_Record, THEN THE Card_Builder SHALL NOT build a Recipe_Card, SHALL leave the record unchanged, and SHALL return an error indicating the record is not approved.
3. THE Card_Builder SHALL write all template text in the Recipe_Card (headings and labels) in the session language.
4. THE Card_Builder SHALL write every confirmed field of the Approved_Record into the Recipe_Card, with each value identical to the confirmed value.
5. WHERE an Ingredient has `original_words` that differ from the confirmed `amount` and `unit`, THE Card_Builder SHALL show both the `original_words` and the confirmed `amount` and `unit` on the same line of the Recipe_Card as that Ingredient.
6. WHERE a field is skipped, empty, or contains only whitespace, THE Card_Builder SHALL omit the field and its heading from the Recipe_Card and SHALL NOT insert placeholder text in its place.
7. THE Card_Builder SHALL produce all text it writes from fixed templates and SHALL NOT include any text written by a model.
8. THE Card_Builder SHALL NOT write the em dash character (U+2014) in any text it writes into the Recipe_Card.

### Requirement 7: JSON export

**User Story:** As a developer or archivist, I want the approved record as JSON, so that I can store or reuse it.

#### Acceptance Criteria

1. WHEN export is requested for an Approved_Record, THE JSON_Exporter SHALL write the Approved_Record as a single UTF-8 encoded JSON document that validates against the Schema with zero validation errors.
2. WHEN the JSON_Exporter writes an Approved_Record, THE JSON_Exporter SHALL include every field of the Approved_Record and SHALL NOT add fields that are not defined in the Schema.
3. WHEN the JSON output for a sample Approved_Record is parsed, THE parsed record SHALL equal the sample Approved_Record, comparing every field value and the order of items in every list (covered by an example-based unit test, not a property test).
4. IF export is requested for a record that is not an Approved_Record, THEN THE JSON_Exporter SHALL NOT write any output and SHALL return an error indicating that the record is not approved.

### Requirement 8: Reuse of the skeleton

**User Story:** As a maintainer, I want the app to need no engine changes, so that it shows the skeleton is reusable.

#### Acceptance Criteria

1. THE Abuela_App SHALL import Skeleton code only through the public exports of `skeleton/src/index.ts`, with 0 import statements in `apps/abuela/` that resolve to any other path inside `skeleton/`.
2. THE Abuela_App SHALL add 0 new files and 0 modified lines under `skeleton/`, as measured by a version control diff of `skeleton/` against the commit preceding the Abuela_App work.
3. THE Abuela_App README SHALL contain a list naming each file or directory written for the Abuela_App, and a statement that no engine code was added to `skeleton/`.
4. THE Abuela_App README SHALL contain 0 em dash characters (U+2014).
5. IF an Abuela_App import resolves to a path inside `skeleton/` other than `skeleton/src/index.ts`, or the diff of `skeleton/` is not empty, THEN THE Abuela_App review check SHALL report a failure that names each offending file and leave `skeleton/` unchanged.

### Requirement 9: Tests

**User Story:** As a maintainer, I want fast tests that need no network, so that the app can be checked on every change.

#### Acceptance Criteria

1. THE Abuela_App test suite SHALL use the Fake_Provider for every model interaction and SHALL make zero outbound network requests and zero calls to a real model.
2. WHEN the full Abuela_App test suite runs on a developer machine with no network connection, THE Abuela_App test suite SHALL complete and report zero failures.
3. THE Abuela_App test suite SHALL include a test that loads `apps/abuela/schema.json` through the Skeleton and asserts that loading succeeds and returns at least one field.
4. THE Abuela_App test suite SHALL include a Fake_Provider test in which a Spanish reply containing "un puñito" produces an Ingredient whose `original_words` equals "un puñito" exactly, including the "ñ" character and with no case or whitespace changes.
5. THE Abuela_App test suite SHALL include a Fake_Provider test in which a reply containing a Vague_Amount produces a proposed value whose status is unconfirmed, and the proposed value SHALL remain unconfirmed until the Person confirms it.
6. THE Abuela_App test suite SHALL include exactly one fast-check property, asserting that FOR ALL Approved_Records, every confirmed field appears in the Recipe_Card and no skipped field appears in the Recipe_Card.
7. THE Abuela_App sample data SHALL describe only fictional people and families and SHALL NOT contain the name, address, phone number, or email address of any real person.

### Requirement 10: Web skin (optional)

**User Story:** As a relative, I want to use the interview on my phone, so that I can sit with my grandmother and fill it in together.

#### Acceptance Criteria

1. WHERE the Web_Skin is built, THE Web_Skin SHALL be a Next.js App Router app in `apps/abuela/`, copied from `apps/tour-onboarding/`.
2. WHERE the Web_Skin is built, THE Web_Skin SHALL render every screen without horizontal scrolling and with no content clipped at viewport widths from 320 px to 480 px.
3. WHERE the Web_Skin is built, THE Web_Skin SHALL size every interactive control to a touch target of at least 44 by 44 CSS pixels.
4. WHERE the Web_Skin is built, THE Web_Skin SHALL provide three screens: a language pick, the interview, and a review screen offering a Markdown export and a JSON export.
5. WHEN the user selects a language on the language pick screen, THE Web_Skin SHALL start the interview in the selected language.
6. WHEN the user answers an interview question, THE Web_Skin SHALL save the session in the browser's storage, so that reloading the page restores all answers given so far.
7. WHERE the Web_Skin is built, THE server SHALL NOT persist answers, and no answer content SHALL be written to server-side storage or logs.
8. IF the browser's storage is unavailable or full, THEN THE Web_Skin SHALL show an error message indicating that the session cannot be saved, SHALL keep the current answers in memory for the open page, and SHALL still allow the Markdown and JSON exports of those answers.
9. WHERE the Web_Skin is built, THE Web_Skin SHALL use no stock icon sets and no emoji as icons.
10. WHERE the Web_Skin is built, THE Web_Skin SHALL be built only after the acceptance criteria of Requirements 1 to 9 are met.
