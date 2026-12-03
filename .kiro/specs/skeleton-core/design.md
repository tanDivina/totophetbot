# Design: skeleton core

This design covers requirements 1 to 6 in `requirements.md`. Requirement numbers appear as `R<section>.<item>`, for example R4.3.

## 1. Module boundaries

The skeleton is a library with no UI and no framework dependency. Each module owns one concern and depends only on modules listed under "uses". Pure modules (no I/O, no clock, no randomness) are marked pure, which keeps them easy to test with fast-check.

| Module (`skeleton/src/`) | Responsibility | Uses | Reqs |
|---|---|---|---|
| `schema/` | Load a schema, check `x-interview` keys, compile an Ajv validator, list the field paths of a record (including array items), map validation errors to field paths, pick hint text for a language | Ajv | R1.1 to R1.4, R3.4 |
| `session/` | The `Session` type and the transitions on it (answer, skip, reopen, change, mark conflict, flag invalid, approve). Assemble the record from confirmed values and re-check it against the schema (`checkRecord`). Serialize and resume. Pure. | `schema/` | R2.1 to R2.4, R3.4 |
| `planner/` | Pick the next at most 3 fields to ask about. Pure. | `session/`, `schema/` | R3.1 to R3.4 |
| `extract/` | Build the extraction request, call the provider, validate the structured result, and turn it into session transitions | `providers/`, `session/`, `schema/` | R4.1 to R4.5 |
| `summary/` | Build the approval summary and content hash from stored values. Pure. | `session/`, `schema/` | R5.1, R5.2 |
| `export/` | JSON and Markdown exporters. Refuse when the hash does not match the approval. Pure. | `summary/`, `session/` | R5.2, R5.3 |
| `providers/` | `ModelProvider` interface, `AnthropicProvider` (default), `BedrockProvider`, `FakeProvider`, and `createProviderFromEnv` | Anthropic SDK (Anthropic only), AWS SDK (Bedrock only) | R6.1, R6.2 |
| `index.ts` | Public exports | all | |

Package entry: `skeleton/package.json` sets `main`, `types` and `exports["."]` to `./src/index.ts`. The skeleton is consumed as TypeScript source. Vitest runs it directly, and the Next.js apps compile it through `transpilePackages: ["@totophetbot/skeleton"]`, so no build has to run before an app or its tests. The `build` script (`tsc -p tsconfig.build.json`, output to `dist/`) is not used by any app, and nothing depends on its output. The CLI launcher `bin/totophetbot.mjs` bundles `src/cli/bin.ts` with esbuild into `skeleton/.cache/` when that bundle is missing or older than the source.

Rules that keep the boundaries clean:

- Only `providers/` may import the AWS SDK or touch the network. Everything else takes a `ModelProvider` as an argument. This makes R6.2 hold by construction.
- Only `extract/` calls a provider to read a reply. The planner, summary and exporters never call a model. This gives R5.1: summary text comes from stored values, not from generation.
- The model never writes to a `Session`. It returns proposals (section 4). Code validates them, then applies them through `session/` transitions.
- The only way to change a `Session` is a function in `session/` that returns a new `Session`. Nothing mutates in place.
- No module logs answer text (product principle on personal data). Errors name field paths, never values.

The interview loop that apps and the CLI run is a thin composition, not a module of its own:

```
planner.next(session)            -> up to 3 questions (or "approval" step)
app shows questions, gets reply
extract.run(provider, session, reply) -> new session
...repeat until step is "approval"
session.checkRecord(session, schema) -> flags fields that break whole-record rules;
                                 if any were flagged, go back to planner.next
summary.build(session)           -> Summary (with hash)
person approves                  -> session.approve(summary.hash)
export.toJson / toMarkdown       -> refuse if the record changed since approval
```

## 2. Schema and `x-interview` (R1)

The data shape is JSON Schema 2020-12, compiled with Ajv (`ajv/dist/2020`). Each field may carry an `x-interview` object:

```ts
type Localized<T> = T | Record<string, T>;   // a plain value, or a map of BCP 47 tag to value

interface InterviewHint {
  question?: Localized<string>;     // plain-language hint for the question
  examples?: Localized<string[]>;   // sample answers, shown or used to guide the model
  language?: string;                // BCP 47 tag, overrides the session language for this field
  sensitive?: boolean;              // true: ask gently, never echo in logs or errors
  order?: number;                   // ask order, lower first; ties keep schema order
}
```

- The allowed keys are exactly the five above. Any other key under `x-interview` fails loading with a message that names the field path (R1.2). A schema that Ajv rejects also fails with the field path when Ajv reports one.
- `question` and `examples` are either a plain value (used for every language) or a map from BCP 47 tag to value, for example `{ "en": "Where do guests meet you?", "es": "¿Dónde se encuentran con los huéspedes?" }`. For `examples` the map values are string arrays, one list per language. Loading fails, naming the field path, when a map is empty, a key is not a well-formed BCP 47 tag (checked with `Intl.getCanonicalLocales`), a `question` value is not a non-empty string, or an `examples` value is not an array of non-empty strings.
- `pickText(value: Localized<T>, language: string): T` lives in `schema/` and is pure. A plain value is returned as is. For a map it takes the first match of: the exact tag, then a key with the same primary language subtag (`es` for `es-MX`, or the reverse), then the first entry in the map's key order. The language passed in is the field's `x-interview.language` if set, else the session language. The planner and the extraction prompt both call `pickText`, so a hint never comes out as a map.
- Required fields come from the standard `required` keyword at each object level.
- `FieldPath` is a JSON Pointer string such as `/name` or `/tours/0/price`. Objects add a segment per property. Arrays of objects add a numeric segment per item (R1.3).
- An array of objects has no fixed length in the schema. The session holds a list of item indexes that exist so far. The planner asks "is there another one?" as a normal question after the last item is `confirmed` or `skipped`. A "yes" adds an item by incrementing the count in `Session.arrays` (section 3). The count is interview bookkeeping and is not part of the record.

`schema/` exports:

```ts
loadSchema(raw: unknown): LoadedSchema         // throws SchemaError(fieldPath, message)
interface LoadedSchema {
  schema: object;                              // the original JSON Schema
  id: string;                                  // schema $id, else "sha256:" + hash of canonical JSON (Session.schemaId)
  validate(record: unknown): ValidationResult; // whole-record validation, all errors collected
  validateField(path: FieldPath, value: unknown): ValidationResult; // one value against its subschema
  hasField(path: FieldPath): boolean;          // path names a field or container (any array index)
  fields(session: Pick<Session, "arrays">): FieldInfo[]; // leaf paths in ask order, with required flag and hint
}

type ValidationResult = { ok: true } | { ok: false; issues: ValidationIssue[] };

interface ValidationIssue {
  keyword: string;       // the failing Ajv keyword, e.g. "minimum", "required", "dependentRequired"
  fields: FieldPath[];   // the fields the error is about; may be empty (see below)
  at: FieldPath;         // where the rule sits: the field, or the object/array it is declared on
}
```

`fields` lists leaf fields only. Siblings are sorted by `x-interview.order` (fields without `order` come after those with one), then schema order, and array items stay together. An array of objects with no entry in `Session.arrays` counts as one item. `required` is true only when the field and all its ancestors are required. `validateField` checks the value inside a wrapper that mirrors its position, so a `$data` rule with no sibling to compare to is simply not applied; `checkRecord` catches it on the whole record. The array index in issue paths is the real one.

Whole-record validation and cross-field rules (R3.4):

- Ajv is created with `allErrors: true`, so one pass reports every failing rule, and with `$data: true`, so a field can compare itself to a sibling. Example in the tour schema: `maxGroup` carries `"minimum": { "$data": "1/minGroup" }`.
- `validate` maps each Ajv error to `fields`. Ajv's `instancePath` is already a JSON Pointer in our `FieldPath` format. The mapping is:
  - A rule on a field (`minimum` with `$data`, `format`, `pattern`, and so on): the error's `instancePath` is the field itself, so `fields` is that path.
  - A rule on an object that names fields in its error params: `required` and `dependentRequired` give `missingProperty` (and `property` for `dependentRequired`), `propertyNames` gives `propertyName`, `additionalProperties` gives `additionalProperty`. Each named property becomes `instancePath + "/" + name`, and `fields` holds all of them.
  - A rule on an object or array that names nothing (`anyOf`, `oneOf`, `not`, `minItems`): `fields` is empty and `at` is the container, which `checkRecord` uses for its fallback. The `if` error itself is dropped, because Ajv reports it only after the errors of the failing `then` or `else` branch. Those branch errors are mapped by the rules above, so a `then` that uses `required` or `dependentRequired` is attributed correctly.
- `ValidationIssue` carries no messages and no values, since Ajv messages can echo data (product principle on personal data).

The unattributed case needs a rule so that the interview cannot stall: `session.checkRecord` falls back to the direct child fields of the failing object that are `confirmed` (section 3). Schema authors should prefer rules that name fields.

## 3. Session state type (R2)

```ts
type FieldPath = string;      // JSON Pointer, e.g. "/tours/0/price"
type FieldStatus = "empty" | "proposed" | "confirmed" | "skipped" | "conflict";

interface Source {
  kind: "reply" | "document";   // a person's reply, or a source the app was given
  turn: number;                 // turn index; for documents, the index in Session.documents
  quote: string;                // exact text the value came from (R4.4)
}

// Discriminated union: the status decides which other properties exist.
// This makes "exactly one state per field" (R2.1) a property of the type.
type FieldState =
  | { status: "empty" }
  | { status: "proposed";  value: unknown; source: Source; reason: "inferred" | "needs-confirmation";
                           assumption?: string }   // shown when asking the person to confirm
  | { status: "confirmed"; value: unknown; source: Source }
  | { status: "skipped" }
  | { status: "conflict";  kept: { value: unknown; source: Source };
                           incoming: { value: unknown; source: Source } };

interface Turn {
  index: number;
  asked: FieldPath[];           // fields the planner asked about this turn
  reply?: string;               // the person's reply text (kept in the session only)
}

type Step = "interviewing" | "approval" | "approved";

interface Session {
  version: 1;
  schemaId: string;             // schema $id or a hash of the schema, checked on resume
  language: string;             // session language, BCP 47 (R3.2)
  fields: Record<FieldPath, FieldState>;     // one entry per known field path
  arrays: Record<FieldPath, number>;         // item count per array-of-objects path (R1.3)
  invalid: Record<FieldPath, "value" | "rule">; // fields to ask again: a proposed value failed its subschema, or the field breaks a whole-record rule (R3.4)
  documents: { name: string; text: string }[]; // sources the app supplies (e.g. a README)
  turns: Turn[];
  step: Step;
  approval?: { hash: string; at: string };   // set only when step is "approved" (R5.2)
}
```

Notes:

- `fields` has one key per path. A path holds one `FieldState`, so a field cannot be in two states (R2.1, R6.3).
- Transitions, all in `session/` and all returning a new `Session`:
  - `propose(session, path, value, source, reason, assumption?)`: `empty` or `proposed` to `proposed`.
  - `confirm(session, path)`: `proposed` to `confirmed`. Only the person's yes reaches this transition. Nothing the extractor applies can call it for a `document` source (R4.6).
  - `answer(session, path, value, source)`: any status except `conflict` to `confirmed`. If the field is already `confirmed` with a different value, it goes to `conflict` instead (R4.3). Equal values leave it as is. Exception: a field listed in `invalid` is being corrected, not contradicted, so the new value replaces the old one directly.
  - `skip(session, path)`: to `skipped` (R2.2). The planner never asks a `skipped` field.
  - `reopen(session, path)`: `skipped` or `confirmed` to `empty`.
  - `change(session, path, value, source)`: person-initiated edit of an earlier answer. Sets `confirmed` directly, from any status including `conflict` (R2.3).
  - `resolveConflict(session, path, choice: "kept" | "incoming")`: `conflict` to `confirmed` with the chosen value.
  - `flagInvalid(session, paths, reason)`: adds the paths to `invalid`. Called by `extract/` for a proposal that failed validation (`"value"`) and by `checkRecord` (`"rule"`). It leaves each field's status and value as they are, so the question can still show the earlier value.
  - `checkRecord(session, schema)`: assembles the record from `confirmed` fields (the same helper `summary.build` uses) and runs `schema.validate`. First it drops every `"rule"` entry from `invalid`, then flags again from the current result. For each issue it flags `issue.fields`; for an issue with no fields it flags the direct `confirmed` children of the failing object. Issues that only say a required field is missing are ignored when that field is `skipped`, since skipping is the person's decision (R2.2). If anything is flagged, `step` is `interviewing`; otherwise it is set as described below.
  - `approve(session, hash)`: only from step `approval`. Stores the hash.
- Any transition that changes a field, apart from `approve`, clears `approval` and moves `step` back to `interviewing`, which invalidates a prior approval (R2.3). A transition that sets a field's value, skips it or reopens it also removes that path from `invalid`. A `"rule"` flag on another field stays until the next `checkRecord`.
- `step` moves to `approval` only inside `checkRecord`, which is the one transition that has the schema. It does so when every required field is `confirmed` or `skipped`, no field is `proposed` or `conflict`, `invalid` is empty and the record has no issue (R3.3, R3.4). Other transitions only move `step` back to `interviewing`. Optional fields that are still `empty` do not block approval.
- Serialization: `serialize(session): string` is `JSON.stringify` of the session with keys in a stable order. `resume(json, schema): Session` parses, checks `version` and `schemaId`, and checks every path against the schema. `resume(serialize(s))` equals `s` deeply (R2.4). Values are JSON-safe by construction since they come from JSON model output and validated JSON Schema data.
- A confirmed value always has a `source` (R4.4). The type allows no `confirmed` state without one.

## 4. ModelProvider interface (R6)

All model calls go through this interface. Free text from the model is only ever a message to the person. Anything that changes state arrives as a structured tool call that code validates.

```ts
interface ModelProvider {
  /**
   * One model turn. The provider forces the model to call the single tool in `tool`
   * (tool choice "any" on Bedrock Converse) and returns its JSON input.
   */
  callTool(request: ToolRequest): Promise<ToolResult>;

  /** Free text for the person, such as a warm rewording of questions. Never applied to state. */
  complete(request: TextRequest): Promise<string>;
}

interface ToolRequest {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  tool: { name: string; description: string; inputSchema: object }; // JSON Schema
  maxTokens?: number;
  temperature?: number;         // default 0 for extraction
}

type ToolResult =
  | { ok: true;  input: unknown }               // not yet trusted; the caller validates
  | { ok: false; reason: "no-tool-call" | "provider-error" };

interface TextRequest {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  maxTokens?: number;
}
```

Implementations:

- `AnthropicProvider` is the default. `createProviderFromEnv()` picks it unless `MODEL_PROVIDER=bedrock`. Its settings and request rules are in `docs/model-providers.md`.
- `BedrockProvider` (task 6): `@aws-sdk/client-bedrock-runtime`, Converse API, model id `us.anthropic.claude-sonnet-4-6`, region `us-east-1`, standard AWS credential chain. No keys in code. Model id and region are constructor options with those defaults.
- `FakeProvider` (task 4): built from a script, a list of `{ match?: (request) => boolean; toolInput?: unknown; text?: string }` entries consumed in order. It records every request so tests can assert on prompts. It throws if the script runs out. It never opens a socket, which gives R6.2.

Two limits follow from "never invent an answer":

- `complete` is used only for wording questions. The planner already decides which fields to ask. A question always works without a model call (fallback: the field's `question` hint, or the field name), so a provider failure never blocks the interview.
- `callTool` results are untrusted input. A failed call (`ok: false`) leaves the session unchanged and the next turn asks again.

## 5. Extractor structured output (R4)

The extractor calls `provider.callTool` once per reply with one tool, `record_extraction`. Its input schema:

```ts
interface Extraction {
  proposals: Proposal[];
  skips: FieldPath[];            // paths the person explicitly declined to answer
  unclear: FieldPath[];          // asked fields the reply did not answer or answered ambiguously
  confirms: FieldPath[];         // `proposed` fields the person accepted in this reply ("yes", "that is right")
}

interface Proposal {
  path: FieldPath;               // any known field path, not only those asked this turn (R4.1)
  value: unknown;                // must satisfy the field's subschema (R4.2)
  quote: string;                 // exact text copied from the reply or a document (R4.4)
  origin: "reply" | "document";
  documentIndex?: number;        // required when origin is "document"
  certainty: "stated" | "inferred";
  // "inferred" is for vague replies where the model picked a concrete value (R4.5)
  assumption?: string;           // short note on what was assumed, e.g. "early morning read as 06:00"
}
```

The prompt tells the model: use only the reply and the supplied documents, copy quotes exactly, leave a field out when unsure, never use outside knowledge, and for vague answers propose a concrete value with `certainty: "inferred"`.

The model's `input` is checked in `extract/` in this order. Each check is code, not model judgment:

1. The input has the `Extraction` shape. Otherwise the whole result is dropped and the turn is treated as "no proposals".
2. Per proposal, `path` is a known field path (or a valid new array item path, within the schema). Unknown paths are dropped.
3. Per proposal, `quote` appears in the source text: the reply for `origin: "reply"`, or `documents[documentIndex].text`. The match is case-insensitive and ignores repeated whitespace. A proposal without a verifiable quote is dropped. This is the code check behind R4.4.
4. Per proposal, `value` passes `validateField(path, value)`. A failing value is not stored. The path goes through `flagInvalid(..., "value")` so the planner asks about it again (R4.2).
5. The valid proposals are applied, in order. The origin decides first: a value from a document never becomes `confirmed` here (R4.6). Only the person's own reply can do that, or the person's yes to a `confirm` question.

| Condition | Result |
|---|---|
| `origin: "document"`, field is `empty` or `proposed` (any `certainty`) | `proposed`, `reason: "needs-confirmation"`. The next question shows the value and where it was found, and asks the person to confirm it |
| `origin: "document"`, field is `confirmed` with an equal value | No change |
| `origin: "document"`, field is `confirmed` with a different value | `conflict`, same handling as a reply |
| `origin: "document"`, field is `skipped` | Dropped. The person declined this field (R2.2) |
| `origin: "reply"`, field is `empty` or `proposed`, `certainty: "stated"` | `confirmed` with source (the person said it) |
| `origin: "reply"`, field is `empty` or `proposed`, `certainty: "inferred"` | `proposed`, `reason: "inferred"`, with the `assumption`. The next question asks the person to confirm the concrete value, quoting the assumption (R4.5) |
| `origin: "reply"`, field is `confirmed` with an equal value | No change |
| `origin: "reply"`, field is `confirmed` with a different value | `conflict`. The next turn asks which is right (R4.3) |
| `origin: "reply"`, field is `confirmed` and listed in `invalid` | `confirmed` with the new value. This is a correction, not a contradiction |
| `origin: "reply"`, field is `skipped` | Treated like `empty`: `confirmed` when stated, `proposed` when inferred. A volunteered answer reopens a skip |

6. Each path in `skips` that is a known field goes through `skip`. A path in `unclear` is left as is and stays on the planner's list.

A reply can be a short "yes" that accepts a proposed field. The model lists those paths in `confirms`. Code applies `confirm` only to a path that is `proposed` now and is in this turn's `Turn.asked`. Any other path in `confirms` is dropped. A reply that gives a different value instead goes through the table above as a new proposal.

Deciding when a stated value is `confirmed` rather than `proposed` is an assumption of this design: a value the person typed is already their answer, so a second "is this right?" would add friction. The approval summary (R5) is where the person checks everything. Inferred values and every document value need a separate confirmation, because the model or a file chose them, not the person (devpost-writer R1.3).

Conflict handling (R4.3) happens in code, by comparing the proposed value to the stored one with deep equality, so the model does not need to notice contradictions itself. Equality is on the schema-validated value, so `"10"` and `10` count as different only if the schema allows both.

Array items named in one reply: a person may list several items at once ("una taza de arroz, un litro de leche y un puñito de sal"), so the model proposes `/recipe/ingredients/0/...`, `/1/...` and `/2/...` while the session holds only item 0. Before the proposals are applied, `extract/` calls `addItem` for the missing items, so every check (valid value, quote found, vague, conflict) still runs on the new fields. An item is added only when a proposal for it passes the checks that do not depend on field state, and only as a contiguous run: index `k` is added only when items 0 to `k - 1` exist or are added in the same turn, so the model writing index 7 never creates item 7. Arrays are handled from the outermost to the innermost, and the parent item of a nested array must exist or be added in the same turn: a proposal for a harvest line under a plot that does not exist adds nothing. At most `MAX_NEW_ITEMS_PER_ARRAY` (10) items are added to one array per turn. A valid proposal for an item the session still does not hold (a gap, or past the cap) is reported as a rejection with reason `unknown-path`, never as an accepted proposal. The planner and `addItem` are unchanged, and the "another item?" question still follows the array count.

## 6. Planner (R3)

`next(session, schema): Plan` is pure.

```ts
type Plan =
  | { step: "ask"; questions: Question[] }       // 1 to 3 questions
  | { step: "approval" };

interface Question {
  path: FieldPath;
  kind: "ask" | "confirm" | "resolve-conflict" | "fix-invalid";
  hint?: string;                 // x-interview.question, resolved with pickText
  examples?: string[];           // x-interview.examples, resolved with pickText
  language: string;              // field language override, else session language (R3.2)
  proposed?: {                   // kind "confirm" only
    value: unknown;
    source: Source;              // quote and origin, so the person sees where it came from
    reason: "inferred" | "needs-confirmation";
    assumption?: string;
  };
  invalidBy?: "value" | "rule";  // kind "fix-invalid" only
}
```

`hint` and `examples` are resolved by `pickText(hint, language)` (section 2): the exact tag, then the same primary language, then the first entry of the map. `language` is the field's `x-interview.language` if set, else the session language.

Order of candidates, taking up to 3:

1. `conflict` fields (kind `resolve-conflict`).
2. `proposed` fields (kind `confirm`). This covers both reasons: `inferred` (a vague reply, R4.5) and `needs-confirmation` (a value read from a document, so the person confirms it before it counts). The `proposed` object on the question lets the app show the value, its quote and, for a document, the document name.
3. Fields listed in `invalid` (kind `fix-invalid`): a proposal that failed validation, or a field that broke a whole-record rule. The fields of one rule are asked together, up to the limit of 3 per turn.
4. Required `empty` fields, sorted by `x-interview.order`, then schema order.
5. Optional `empty` fields, same sort, only after all required fields are done.

`skipped` fields are never candidates (R2.2). When no candidate exists in groups 1 to 4, the plan is `approval` (R3.3). A planner call never validates the record itself. The loop calls `session.checkRecord` first (section 1), so a rule failure shows up as group 3 candidates. Optional empty fields never block approval, but the app may ask them first if it wants. The CLI asks them until the person says "done".

## 7. Summary, approval and export (R5)

```ts
interface Summary {
  rows: { path: FieldPath; label: string; value: unknown; status: "confirmed" | "skipped" }[];
  record: unknown;               // the record built from confirmed values only
  hash: string;                  // sha-256 hex of canonical JSON of `record` plus skipped paths
}
```

- `summary.build(session, schema)` is pure and takes only stored values (R5.1). No provider argument exists, so the model cannot write into it.
- `record` is assembled from `confirmed` fields. `skipped` and `empty` fields are absent. `build` runs the same record check as `session.checkRecord`. `checkRecord` runs before the approval step, so a failure here means the loop skipped it. In that case `build` returns an error listing the failing paths and does not produce a hash. It is a safety net, not the way a person learns about a bad record.
- Canonical JSON means sorted object keys and no whitespace, so equal records give equal hashes. Changing any confirmed value changes the hash (R6.3). Skipped paths are part of the hashed input, so skipping a field after approval also invalidates it.
- `approve(session, hash)` stores the hash and timestamp. Export recomputes the hash from the current session and refuses if it differs from the approved one (R5.2).
- Exporters: `toJson(session, schema)` returns the record, validated against the schema (R5.3). `toMarkdown(session, schema)` renders the summary rows, using labels from the schema `title` fields, falling back to the property name. Both throw `ExportError("not-approved" | "changed-since-approval")` instead of returning a record.

## 8. Testing approach (R6)

- Unit tests per module with Vitest. Model calls use `FakeProvider` only, so no test needs a network or credentials.
- One end-to-end test runs a full interview with a scripted provider: ask, reply, conflict, vague answer, skip, approval, export.
- fast-check properties (R6.3):
  - For any sequence of valid transitions, `resume(serialize(s))` deep-equals `s`.
  - For any sequence of transitions, every field has exactly one valid `FieldState`, and the invariants in section 3 hold (a `confirmed` state has a source, `approval` exists only when `step` is `approved`).
  - For any approved session, changing any confirmed value produces a different hash.
- The extractor gets table tests for each row in the step 5 table, plus cases for a dropped proposal (bad quote, unknown path, invalid value) and for `confirms` (accepted only when `proposed` and asked this turn).
- Localized hints: `pickText` returns the exact tag, then the same primary language, then the first entry. Loading fails with the field path for an empty map, a bad tag, or a wrong value type.
- Cross-field rules: a record with `maxGroup < minGroup` gets `maxGroup` flagged `"rule"`, the planner returns it as `fix-invalid`, and a corrected answer clears the flag and reaches `approval`. Also cases for `dependentRequired` (all named fields flagged), an unattributed error (fallback to confirmed children), and a skipped required field (not flagged).
- A fast-check property: for any session, no `document` proposal applied by `extract/` produces a `confirmed` field.

## 9. Decisions to confirm

- Stated values from a person's reply become `confirmed` immediately. Inferred values and all document values wait for the person's confirmation (section 5).
- The unattributed-error fallback in section 2 (flag the confirmed children of the failing object) can re-ask more fields than needed. Schema authors are told to write rules that name fields. Confirm this is acceptable for the two apps.
- Quote verification is a substring check after normalizing case and whitespace. A reply in another language than the quote is not handled, since quotes are copied, not translated.
- Optional fields never block approval.
- `x-interview` allows five keys (`question`, `examples`, `language`, `sensitive`, `order`). The requirements list these as the extension's contents. Adding a key later means changing `schema/`.
- `examples` as a language map holds one string array per language, not a single string per language, so each language can have several examples.
