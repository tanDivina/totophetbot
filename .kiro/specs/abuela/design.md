# Design: abuela

This design covers requirements 1 to 10 in `requirements.md`. Requirement numbers appear as `R<section>.<item>`. Skeleton requirements appear as `skeleton R<section>.<item>`. Names such as `loadSchema`, `Session`, `checkRecord`, `createProviderFromEnv`, `requireApproved` and `FakeProvider` come from `.kiro/specs/skeleton-core/design.md` and the skeleton's public exports in `skeleton/src/index.ts`. The layout follows `.kiro/specs/tour-onboarding/design.md`.

## Overview

A grandparent or relative is interviewed, in English or Spanish, about one family recipe and the story behind it. The interview keeps the person's own words for ingredient amounts ("un puñito"), proposes a concrete value when an amount is vague, and lets the person confirm it. A printable recipe card is built by code from the approved answers.

Abuela is a stretch app for the December 4 2026 submission, built in the Kiro IDE to compare that workflow with the CLI and Crew. The root README will list it once it exists (R8.3), the same way it lists `tour-onboarding` and `finca-report` today.

The app is a schema, prompts, export templates and, last and optional, a web skin copied from `apps/tour-onboarding/`. It adds no engine code (R8). Where something cannot be done through the skeleton's public exports, that is a skeleton gap, and it gets fixed and tested in `skeleton/`, not worked around here. One such gap is flagged below in "Decisions to confirm".

## Architecture

The app runs the skeleton's own interview loop, unchanged: `planner.next`, show questions, take a reply, `extract(...)`, repeat, `checkRecord`, `buildSummary`, show the summary, `approveSession`, export. Abuela supplies the schema, the prompts and the export templates; the skeleton supplies every piece of state and every transition.

```
apps/abuela/
  schema.json            the data shape, hints and the sensitivity flags (task 2)
  src/prompts/           English and Spanish prompt text for the extractor (task 3)
  src/export/            pure functions: the card builder (Markdown) and the JSON exporter (task 4)
  src/labels.ts          field labels and fixed phrases per language (en, es)
  app/                   optional Next.js App Router skin, copied from tour-onboarding (task 6, last)
  samples/               fictional family recipes
  test/
```

Everything imports `@totophetbot/skeleton` through its public entry point only (R8.1). Deep imports such as `@totophetbot/skeleton/src/...` are not allowed. A test greps `apps/abuela/{src,app,test}` for an import that resolves to a path inside `skeleton/` other than the package name, the same check `apps/finca-report/test/reuse.test.ts` runs for finca-report.

`package.json` is modelled on `apps/tour-onboarding/package.json`: name `@totophetbot/abuela`, a dependency on `@totophetbot/skeleton`, `vitest` and `fast-check` for tests.

### Reuse of the skeleton (R8)

- **Public API only (R8.1).** `package.json` depends on `@totophetbot/skeleton`; all imports use that package specifier. A test (`test/reuse.test.ts`, modeled on `apps/finca-report/test/reuse.test.ts`) walks `apps/abuela/{src,app,test}` for every `from`/`import(`/`require(` specifier and fails on one that is `@totophetbot/skeleton/...` or a relative path leaving `apps/abuela`.
- **No diff under `skeleton/` (R8.2, R8.5).** A test (or a CI script) runs `git diff --name-only <base>..HEAD -- skeleton/` and fails, naming the offending paths, if the diff is non-empty. This is the same check referenced in finca-report's design and tour-onboarding's "What counts as an engine gap" note.
- **README (R8.3, R8.4).** `apps/abuela/README.md` lists every file or directory written for the app (the same list as the Architecture tree above) and states no engine code was added to `skeleton/`. The README contains no em dash character; a test or a manual check (mirroring the R6.8 scan below) verifies this.

### Provider and tests wiring (R1.6, R9)

`createProviderFromEnv()` (skeleton `providers/factory.ts`) is the only place a provider class is chosen, matching tour-onboarding and finca-report. Tests never call it; they construct `FakeProvider` directly with a scripted array of `{ match?, toolInput?, text? }` entries, as `apps/tour-onboarding/test/*.test.ts` does (R9.1). No test opens a socket (`FakeProvider` "never opens a socket and never reads credentials", skeleton `providers/fake.ts`), so the full suite runs offline (R9.2).

## Components and Interfaces

### Language handling (R1)

- **Choosing the language (R1.1 to R1.3).** The first screen (or, for the CLI, the first prompt) offers exactly English and Spanish and sets `Session.language` via `createSession(schema, { language })`. No question is asked before a language is chosen; the app keeps the language screen displayed and the interview unstarted until the person picks one (R1.3), the same gate tour-onboarding's language pick uses.
- **Questions and summary in the chosen language (R1.4).** The planner resolves `hint`/`examples` for the session language through the skeleton's `pickText` (skeleton design section 2), the same as tour-onboarding. Fixed phrases, headings and buttons come from `src/labels.ts`, one table per language, with a test asserting both tables have the same keys (mirroring tour-onboarding's `labels.ts` test).
- **Replying in either language (R1.5).** The extraction prompt states the chosen language and tells the model the person may answer in English, Spanish, or a mix, and that quotes are copied exactly, never translated (same rule as tour-onboarding design section 3 and the skeleton's quote check, skeleton design section 9). The app shows no error or language-switch prompt on a mixed-language reply; this is a prompt instruction, not new session state, so there is nothing to flag back to the skeleton.
- **Provider selection (R1.6, R1.7).** The app calls `createProviderFromEnv()` once per session and does not otherwise choose Bedrock or Anthropic in its own code. If `createProviderFromEnv()` throws `ProviderConfigError`, the app shows an error naming that the model provider is not configured, does not start the interview, and leaves the language already chosen on screen (R1.7). This is the same contract tour-onboarding and finca-report rely on; no app code picks a provider class directly.

### Honest, skippable interview (R3)

This requirement maps directly onto skeleton behaviour that already exists, with no new app logic beyond wiring the loop:

- **No invented text (R3.1).** The extractor's own rule, "use only the reply and the documents, never outside knowledge" (skeleton `extract/extract.ts` system prompt), is the mechanism. Abuela adds no document sources (no files are supplied to the session), so every proposal's `origin` is `"reply"`.
- **Skip leaves a field empty (R3.2, R3.4).** `skip(session, path)` sets the field to `skipped` with no placeholder (skeleton design section 3). The planner never re-offers a `skipped` field unless the person asks to `reopen` it (R3.3). Every field, including `story` and `taughtBy`, is skippable, and `checkRecord` reaches `approval` with all of them `skipped` because none of them being `confirmed` is required for approval beyond the usual "required or skipped" rule (skeleton design section 3).
- **One-action skip, no re-ask, up to 3 questions (R3.3, R3.6).** The UI (CLI prompt or web skin) offers a single skip control per question, calling `skip` directly. `planner.next` already caps a turn at `MAX_QUESTIONS_PER_TURN` (3) (skeleton `planner/types.ts`), so R3.6 is satisfied by using the planner's `Plan.questions` as given, with no app-side truncation needed.
- **Changing an earlier answer (R3.5).** The review or "go back" control shows the field's current value and calls the skeleton's `change(session, path, value, source)`, which sets `confirmed` directly from any status and leaves other fields untouched (skeleton design section 3).
- **No answer text in logs, discarded at session end (R3.7).** The app never writes `Session.turns[].reply` or any field value to a log; errors it emits name a field path only, following the same rule the skeleton's own `ValidationIssue` and `ExportError` already use (skeleton design sections 2 and 7). For the CLI, the session lives in memory and in the `--out` file the person asked for; nothing else persists it. For the web skin, see the Web skin section below (R10.6, R10.7).
- **Save/update failure (R3.8).** If a transition call throws (for example `SessionError` from an invalid transition), the app shows an error that the answer was not saved and keeps rendering the session from before the failed call, since every skeleton transition is pure and returns a new `Session` only on success (skeleton design section 3); a thrown error means the caller's `session` variable was never reassigned.

### Approval (R5)

- **Summary built by code (R5.1).** `buildSummary(session, schema)` returns `Summary.rows`, each row `confirmed` with its value or `skipped`, with no model call in its path (skeleton design section 7, `summary/build.ts`). The review screen renders `rows` directly in the session language, using `labels.ts` for the row labels (falling back to the schema `title`/property name the way `buildSummary` already does).
- **Approving (R5.2).** `approveSession(session, schema)` computes the hash from current stored values and calls `approve` (skeleton `summary/build.ts`). The Approved_Record is exactly what `buildRecord` assembles from `confirmed` fields at that moment; nothing is copied by the app outside that call.
- **Declining (R5.3).** The app does not call `approveSession`; the person returns to the interview or review screen and uses `change`/`reopen` as in R3.5.
- **Record changes before approval (R5.4).** Any field transition other than `approve` drops a prior `approval` and returns `step` to `interviewing` (skeleton design section 3). The review screen always renders the summary freshly from the live `Session`, so a changed record never shows a stale summary; there is no separate "discard and rebuild" step to write, since the skeleton makes a stale summary impossible to display in the first place.
- **Refusing to export after approval drift (R5.5) and without approval (R5.6).** Both the card builder and the JSON exporter call the skeleton's `requireApproved(session, schema)` before writing anything (skeleton `export/guard.ts`). `requireApproved` throws `ExportError("not-approved", ...)` when `step !== "approved"` or no `approval` is stored, and `ExportError("changed-since-approval", ...)` when the rebuilt hash differs from the approved one. The app surfaces the `ExportError.code` as the matching message and leaves the `Session` untouched either way, since `requireApproved` only reads.

### Recipe card export (R6) and JSON export (R7)

Both exporters live in `src/export/`, are pure, and take a `Session` and the `LoadedSchema`. Following the pattern in `apps/tour-onboarding/src/export/guard.ts`, abuela wraps the skeleton's `requireApproved` in a small local `approvedRecord(session, schema)` helper so both exporters share one call site:

```ts
// src/export/guard.ts
import { ExportError, requireApproved, type LoadedSchema, type Session } from "@totophetbot/skeleton";
export { ExportError };
export function approvedRecord(session: Session, schema: LoadedSchema): Record<string, unknown> {
  return requireApproved(session, schema).summary.record;
}
```

```ts
exportJson(session, schema): string                 // JSON.stringify(approvedRecord(...), null, 2)
exportCard(session, schema, lang): string            // the Recipe_Card, Markdown
```

#### Card builder (R6)

`exportCard` builds a single Markdown document by code, with no model call (R6.1). It refuses through `approvedRecord`/`requireApproved` for a record that is not approved, leaving the record unchanged and surfacing the guard's error (R6.2). All template text (headings, labels) comes from `labels.ts` resolved for the session language (R6.3).

```
# {dishName}

{taughtBy line, only if present}
{taughtWhen line, only if present}

## Ingredients
- {name}: {original_words} ({amount} {unit})      (only when original_words differs from amount+unit)
- {name}: {amount} {unit}                          (when original_words is absent or equal)
- {name}                                            (when neither amount nor unit nor original_words is present)

## Steps
1. {step}

Servings: {servings}

{story block, only if present}
{madeWhen line, only if present}
{tips block, only if present}
{photoCaption line, only if present}
```

- **Only confirmed fields, verbatim (R6.4).** Each line is populated from the `Approved_Record`'s own value, read through `approvedRecord`, with no reformatting of the text itself (numbers and labels format the shell, not the person's words).
- **Ingredient line with differing original words (R6.5).** For each Ingredient in the approved record, if `original_words` is present and does not equal the literal join of `amount` and `unit` (trimmed, case-sensitive string compare, since both are confirmed strings), the card shows both on one line, `original_words` first; otherwise it shows `amount`/`unit` alone, or just `name` if neither is present. This is pure string comparison in `src/export/`, not a skeleton concern.
- **Omit empty/skipped/whitespace-only fields (R6.6).** A field absent from `Approved_Record` (skipped or empty) is already absent from `buildRecord`'s output (skeleton design section 1: "`skipped` and `empty` fields are absent"). A field present but all-whitespace is still a `confirmed` value in the skeleton's model (whitespace is a value the person gave); the card builder additionally checks `value.trim() !== ""` before writing a line, and omits the heading too, since R6.6 asks for whitespace-only values to be treated like empty ones at render time, which is a template concern, not a session-state concern.
- **No model text, no em dash (R6.7, R6.8).** Every string the template writes is a fixed label or a value copied from the record. A test scans the compiled template strings in `src/export/card.ts` and the rendered output of sample records for the character U+2014 and fails if found (mirrors the WhatsApp exporter's punctuation test in tour-onboarding's test suite, `test/export.test.ts`).

#### JSON export (R7)

`exportJson` returns `` `${JSON.stringify(approvedRecord(session, schema), null, 2)}\n` ``, the same shape as tour-onboarding's `exportJson` (`apps/tour-onboarding/src/export/json.ts`).

- **Valid UTF-8 JSON that validates against the Schema (R7.1).** `approvedRecord` returns the record `requireApproved` already validated through `buildSummary`/`checkRecord` against `schema` before approval was allowed to complete (skeleton design section 1); `JSON.stringify` on confirmed-only string/number/array values is always valid UTF-8 JSON text.
- **Only schema fields, nothing extra (R7.2).** `buildRecord` only ever writes paths that exist in `session.fields`, which are exactly the schema's leaf paths (skeleton `session/record.ts`); the exporter adds nothing to the object it receives.
- **Round trip on a sample (R7.3).** Covered by an example-based unit test, not a property test, per the requirement text: parse `exportJson`'s output and deep-equal it against the sample `Approved_Record`, including array order.
- **Refuse without approval (R7.4).** `approvedRecord` throws `ExportError("not-approved", ...)` before any `JSON.stringify` call; no output is produced.

### Web skin (optional, R10)

If built, the web skin is a direct copy of tour-onboarding's `app/`, re-pointed at abuela's schema, prompts and `src/export`, per R10.1. Its own decisions (storage, viewport, touch targets) mirror tour-onboarding design section 5 and are not re-litigated here, since R10 only applies once Requirements 1 to 9 are met (R10.10). It comes last, after the schema, prompts, labels and exporters above.

## Data Models

### Recipe schema (R2)

The root has one required object, `recipe`, holding the ten fields of R2.1. There is no array of top-level items (one recipe per session), but `ingredients` and `steps` are arrays, so the skeleton's array-of-objects and array-of-strings handling still applies (skeleton design section 2).

| Field | Type and rule | Required |
|---|---|---|
| `dishName` | string | yes |
| `taughtBy` | string, who taught the dish | yes |
| `taughtWhen` | string, free text ("when I was a girl", "in the nineties") | no |
| `servings` | integer, `minimum: 1` | yes |
| `ingredients` | array of Ingredient, `minItems: 1` | yes |
| `steps` | array of string, `minItems: 1` | yes |
| `story` | string, the memory behind the dish | no |
| `madeWhen` | string, when the dish is made (an occasion, a season) | no |
| `tips` | string | no |
| `photoCaption` | string | no |

Every leaf field is required to exist in the schema per R2.1, but R3.4 lets the person skip any question, including story and who-taught-it, and still finish the interview. Required in the table above means "asked before optional fields and not silently invented", matching the skeleton's model: a required field can still end as `skipped` (skeleton design section 3, `checkRecord`), which is how `taughtBy` and `story` stay skippable (R3.4) while being asked early (R2.1 lists them as named fields, not as optional ones). `taughtWhen`, `madeWhen`, `tips` and `photoCaption` are modeled as optional in the schema, since R2.1 names them without requiring an answer and the requirements only call out `taughtBy` and `story` for mandatory sensitivity handling (R2.5).

### Ingredient

| Field | Type | Required |
|---|---|---|
| `name` | string | yes |
| `amount` | string | no |
| `unit` | string | no |
| `original_words` | string | no |

All four fields are strings (R2.2). `name` is the only one `required` in the object schema; `amount`, `unit` and `original_words` are optional at the schema level because an ingredient can be named with no quantity at all ("salt, to taste" with nothing else), and because a value is absent until the person's reply produces one. `ingredients` is an array of Ingredient with `minItems: 1` (R2.3). `steps` is an array of string with `minItems: 1`, and order is preserved because it is a plain array, not a set (R2.4).

Decisions behind the table:

- **`amount` is a string, not a number (R2.2, flagged in "Decisions to confirm").** R2.2 states all four Ingredient fields are strings. This differs from `finca-report`, where harvest `amount` is `number` with a separate `unit` enum (`.kiro/specs/finca-report/design.md` section 2). A family recipe amount is often not a number at all even once confirmed: "a splash", "to taste", "2 to 3", "a pinch or two". Keeping `amount` a string lets a confirmed value be exactly what the person agreed to, including a range or a word, without forcing a parse. The schema therefore has no `minimum`/`exclusiveMinimum` rule on `amount`, unlike finca-report's harvest amount.
- **Propose-and-confirm for vague amounts (R4.2, skeleton R4.5).** When the person gives a Vague_Amount, the extractor proposes a `certainty: "inferred"` value for `amount` (and `unit` where it applies) with an `assumption`, exactly as the skeleton extractor's table handles any inferred reply value (skeleton design section 5). No app-side proposal-count logic is added; the normal propose-and-confirm loop asks again on a non-confirmation, non-rejection reply (R4.8, skeleton R4.5/R4.6). Because `amount` is a string, the proposed value can itself be "a small handful" turned into "2 tablespoons" or something still qualitative like "a small handful (about 2 tablespoons)", at the prompt's judgement; the schema only requires the confirmed value be a non-empty string once stored.
- **`original_words` is never machine-written after it is set (R4.1, R4.3).** `original_words` is populated once, from the exact text the person used, with its own `quote`-checked proposal going through the skeleton's normal `confirmed` path (the same "stated value becomes `confirmed` immediately" rule the skeleton design uses for any reply value, skeleton design section 5). `original_words` is not a field the extractor re-proposes once it is `confirmed`: the prompt instructs the model to copy the person's amount phrase into `original_words` and, separately, into `amount`/`unit` only when it is already concrete, or to leave `amount`/`unit` for a later inferred proposal when the phrase is vague. Confirming `amount`/`unit` later does not touch `original_words`, since they are different field paths and the skeleton transitions only change the path they are called on (R4.3).
- **No unit enum.** Unlike finca-report's fixed list of farm units, `unit` here is free text, because family units ("una pizca", "a splash", "to taste") are not a fixed, listable set, and a family recipe is not compared or totalled across recipes.
- **Conflicts (R4.4).** A second, different value for the same field in one interview (for example the person restates an ingredient's amount differently later) is handled by the skeleton's own `answer`/conflict transition (skeleton design section 3, skeleton R4.3): the field becomes `conflict`, both values are kept, and the planner asks which is right. No app code decides this; it is the skeleton's normal behaviour for any field, ingredient or not.
- **"Un puñito" (R4.5).** A Spanish reply with "un puñito" is stored in `original_words` by the skeleton's quote-checked proposal path exactly as given, with no translation, since the quote check compares to the reply text, not to a translated value (skeleton design section 9, mirrored in tour-onboarding design section 3). It is treated as a Vague_Amount, so `amount`/`unit` go through propose-and-confirm rather than being set directly.
- **`x-interview.sensitive` on two fields (R2.5).** `recipe.story` and `recipe.taughtBy` each carry `"x-interview": { "sensitive": true }`. This is the only `x-interview` key those two fields need beyond `question`/`examples`; `sensitive` asks the skeleton's planner to word the question gently and keeps it out of logs and error messages, which the skeleton already does for any field with the flag (skeleton design section 2).
- **Hints in `en` and `es` on every leaf field (R2.1).** Every leaf field under `recipe` and under the Ingredient item schema has `x-interview.question` as a `{ en, es }` map, and `examples` where an example helps (for instance `ingredients[].amount` gets examples like `"a handful"` / `"un puñito"`). `order` is set so questions come in a natural sequence: dish name, who taught it, when, servings, ingredients, steps, story, when made, tips, photo caption.
- **Ajv validity (R2.6).** The schema is plain JSON Schema 2020-12 with no `$data` cross-field rule (there is no analogue to tour-onboarding's `minGroup`/`maxGroup`), so `loadSchema` compiles it with zero validation errors on an empty or a filled record, the same guarantee tour-onboarding's `test/schema.test.ts` checks (R2.6).
- **`servings` (R2.7).** `servings` is `{ "type": "integer", "minimum": 1 }`, the same shape finca-report and tour-onboarding use for small positive counts (`durationMinutes`, `minGroup`).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system, essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Most of this feature is either skeleton behaviour already covered by the skeleton's own properties (session transitions, hashing, quote checks) or UI/export wiring that one unit test per case covers as well as a generated one. Per R9.6, exactly one property is written.

### Property 1: Card field presence matches confirmation status

For all Approved_Records, every confirmed field appears in the Recipe_Card and no skipped field appears in the Recipe_Card.

**Validates: Requirements 9.6, 6.4, 6.6**

## Error Handling

- **Provider not configured (R1.7).** `createProviderFromEnv()` throws `ProviderConfigError`. The app shows that the model provider is not configured, does not start the interview, and keeps the chosen language on screen.
- **Save or update failure (R3.8).** A thrown `SessionError` from a transition is shown as "the answer was not saved"; the session shown to the person stays the one from before the failed call, since transitions are pure and only return a new `Session` on success.
- **Export without approval, or after drift (R5.5, R5.6, R6.2, R7.4).** `requireApproved` throws `ExportError` with code `"not-approved"` or `"changed-since-approval"`. Both `exportCard` and `exportJson` propagate it unchanged through `approvedRecord`; the app renders the code as an error message naming the reason, never a value, and performs no write.
- **Schema or build errors are developer-time, not user-time.** `loadSchema` throwing `SchemaError` on a malformed `schema.json` is caught by `test/schema.test.ts` before any session ever runs; it is not a runtime path the interview needs to handle.
- **Reuse check failures (R8.5).** The import-scan and `skeleton/` diff checks report a failing test naming each offending file; they do not change any file under `skeleton/`.

## Testing Strategy

- `test/schema.test.ts`: loads `apps/abuela/schema.json` through `loadSchema` and asserts it returns at least one field (R9.3), accepts a complete and a minimal (all-skipped) record, and checks every leaf field has an `en` and an `es` question.
- `test/extract.test.ts` (`FakeProvider` only):
  - A Spanish reply containing "un puñito" produces an Ingredient proposal whose `original_words` equals `"un puñito"` exactly, case and accents preserved (R9.4).
  - A reply containing a Vague_Amount produces a `proposed` (unconfirmed) `amount`/`unit`, which stays unconfirmed until a later reply confirms it (R9.5).
- `test/export.test.ts`: unit tests per export function (card and JSON) for presence/absence of each field kind (filled, skipped, whitespace-only), the ingredient "original words differ" line, the no-em-dash check (R6.8), and `ExportError` on an unapproved or changed-since-approval session (R5.5, R5.6, R6.2, R7.4).
- `test/export.property.test.ts`: exactly one fast-check property (R9.6), configured for at least 100 runs, tagged in a comment:

  **Feature: abuela, Property 1: For all Approved_Records, every confirmed field appears in the Recipe_Card and no skipped field appears in the Recipe_Card.**

  The generator builds a `Session` through the skeleton's own transitions (`createSession`, `change`, `skip`, `approveSession`, following the pattern in `apps/tour-onboarding/test/helpers/approved.ts`), picking for each field, at random, a confirmed string/number value or `skip`, then exports the card and asserts: every `confirmed` field's value text appears in the rendered card, and no `skipped` field's label/heading appears in it.
- `test/reuse.test.ts`: the public-API-only import scan and the `skeleton/` diff check (R8.1, R8.2, R8.5), modeled on `apps/finca-report/test/reuse.test.ts`.
- `test/json-roundtrip.test.ts`: example-based, not property-based (per R7.3): parses `exportJson`'s output for a sample Approved_Record and deep-equals it against the sample, including array order.
- Sample data (`samples/`) describes a fictional family only, with no real name, address, phone number or email (R9.7), the same convention as tour-onboarding's "Sendero Verde Tours" and finca-report's fictional farm.
- No test opens a socket; the only model path used in tests is `FakeProvider` (R9.1, R9.2).

No other property-based tests are written. R6.4, R6.5 and R6.6 (field presence and the ingredient line) are covered above by unit tests on representative records rather than by additional properties, since the single required property above already covers the field-presence invariant across random records; adding further property tests was intentionally avoided per the brief.

## Decisions to confirm

- **`amount` as a string is a deliberate read of R2.2, not a skeleton gap.** Nothing in the skeleton forces `amount` to be numeric; the schema is free to type any leaf field as a string, and the extractor's propose-and-confirm flow (skeleton R4.5) works the same whether the proposed value is a number or a string, since `validateField` only checks the proposed value against whatever subschema the app wrote. The one real mismatch to flag: because `amount` has no numeric type, there is no `exclusiveMinimum`-style guard the way finca-report's harvest `amount` has, so a nonsensical string like `"-3"` or `""` for a *confirmed, non-whitespace* amount would pass schema validation. This is accepted here as a deliberate trade-off (a free-text amount is the point, per R2.2 and the "un puñito" example), not something that needs a skeleton change. Confirm this reading is acceptable, or add a `minLength: 1` to `amount`/`unit` if an empty-but-confirmed string should be rejected at the schema level.
- **Interview-required versus schema-required.** `dishName`, `taughtBy`, `servings`, `ingredients` and `steps` are schema-`required`, but R3.4 lets `taughtBy` (and the optional `story`) end up `skipped`. This is the skeleton's existing "required can still be skipped" rule (skeleton design section 3), not new behaviour, but it is worth the user confirming that `taughtBy` should be schema-`required` (asked early, before optional fields) even though it is explicitly listed in R3.4 as skippable, versus modeling it as schema-optional like `story`.
- **No conversion or totals.** Unlike finca-report, nothing here sums quantities across ingredients or recipes; `unit` is free text and two ingredients with the same name in different sessions are never compared.
- **Quote verification stays a substring check.** As in the skeleton (skeleton design section 9) and tour-onboarding, a reply in a different language than the quote is not specially handled, since quotes are copied, not translated; this applies to `original_words` the same as any other field.
- **Card ingredient-line equality check is a plain string compare.** "Differ" in R6.5 is read as: `original_words` is present and its trimmed text is not identical to `` `${amount} ${unit}` `` (or `amount` alone when `unit` is absent). A looser, semantic equality (for example "a handful" vs "2 tablespoons" being judged as "the same thing") is not attempted; that would need a model call at export time, which conflicts with "built by code, no model text" (R6.7).
- **Web skin, if built, is a direct copy of tour-onboarding's `app/`,** re-pointed at abuela's schema, prompts and `src/export`, per R10.1. Its own decisions (storage, viewport, touch targets) mirror tour-onboarding design section 5 and are not re-litigated here since R10 only applies once Requirements 1 to 9 are met (R10.10).
