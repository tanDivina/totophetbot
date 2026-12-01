# Design: devpost-writer

This design covers requirements 1 to 6 in `requirements.md`. Requirement numbers appear as `R<section>.<item>`, for example R3.2. Skeleton terms (`Session`, `FieldState`, `Source`, `ModelProvider`, `Plan`) are defined in `.kiro/specs/skeleton-core/design.md`.

## 1. How the app uses the skeleton

The app imports `@totophetbot/skeleton` and does not fork or patch it. What the app adds:

| Piece | Where | What it does |
|---|---|---|
| Schema | `apps/devpost-writer/schema.json` | The Devpost record (section 2) |
| Source readers | `apps/devpost-writer/src/sources/` | Turn a repo URL and the rules into `RepoFacts`, documents and `Requirement[]` |
| Checklist builder | `src/checklist/` | Pure code: requirements + record + repo facts to a checklist |
| Draft and claim check | `src/draft/` | Prompt for the story, and the pure claim check |
| Exporters | `src/export/` | Devpost-ordered Markdown, checklist Markdown, JSON. They call the skeleton exporters first, so the hash check is inherited |
| Next.js app | `app/` | Three screens and the API routes (section 6) |

Wiring with the skeleton:

- **Documents.** Every source text becomes an entry in `Session.documents`: the README as `README.md`, the license as `LICENSE`, the manifest as `package.json`, each file under `.kiro/` by its repo path, and each section of the rules as `rules: <heading>` (or `rules` when the text has no headings). The document `name` is the provenance shown to the person (R1.3). The skeleton extractor then proposes values from these documents. By the skeleton rules, a value with `origin: "document"` can only become `proposed` with `needs-confirmation`, so the person confirms it before it counts.
- **Facts that are not answers.** Some source facts are not interview answers (is the repo public, which license file exists, the file list). They live in `RepoFacts` (section 3) next to the session, not in it. They are inputs to the checklist only. Fields such as `license` and `repoUrl` are still proposed from the documents and confirmed by the person.
- **Repo URL match (R2.3).** When a repo was read, the app builds the schema it loads at runtime by copying `schema.json` and replacing the `repoUrl` subschema with `{ "const": "<canonical repo URL>", "type": "string", "format": "uri" }` (keeping its title and `x-interview`). The canonical form is `https://github.com/<owner>/<repo>`, without `.git` or a trailing slash. A mismatching answer fails `validateField`, is flagged by the skeleton as invalid and asked again, with the exact URL shown in the hint. The copy has a different `schemaId`, which is fine because the session lives in one browser. When no repo could be read, the unmodified schema is used and any GitHub repo URL is accepted. No engine change is needed.
- **Optional fields the checklist needs.** Beyond the list in R2.1, the schema has `videoLengthSeconds` and `startDate`. They exist so that the rules "video under 3 minutes" and "started after the start date" can be checked from a confirmed value instead of guessed. Like all optional fields, they never block approval.
- **Unknown items become questions (R3.4).** A requirement whose check needs a field that is still `empty` is `unknown`, and that field is an ordinary empty optional field the planner asks about. For this to work, the checklist builder is run on every loop, and the app asks the optional fields named by `unknown` checks before it offers approval. This is app-level ordering: the app takes the planner's `approval` plan and, when the checklist has `unknown` items with an empty field behind them, asks those fields first through the same question rendering. A skipped field stays `unknown` and is shown as such.
- **After approval.** The draft step takes the approved `Session` and `Summary.record`. It never reads `proposed`, `skipped` or `empty` fields.

If a requirement turns out to need an engine change, it goes into `skeleton/` with its own tests (as the requirements say), not into this app.

## 2. Schema

`schema.json` covers the fields in R2.1. Field names and limits:

- Required: `projectName` (60), `tagline` (200, R2.2), `inspiration`, `whatItDoes`, `howBuilt`, `challenges`, `accomplishments`, `learned`, `whatsNext` (3000 each), `builtWith` (array of strings, at least one), `repoUrl`, `license`, `category` (enum `Resurrection`, `Frankenstein`, `Skeleton Crew`, `Costume Party`).
- Optional: `demoUrl`, `videoUrl`, `videoLengthSeconds`, `startDate`, and `toolUsage`.
- `toolUsage` is an object with seven optional string properties: `specs`, `hooks`, `steering`, `mcp`, `propertyBasedTests`, `powers`, `customAgents`. Each is a short description of how the tool was used. A tool the person did not use is skipped, and it is then absent from the record and the story.
- URL fields use `format: "uri"` plus `pattern: "^https?://"` (R2.3). `repoUrl` also requires the `https://github.com/<owner>/<repo>` shape.
- Section order in the exports follows the schema `order` values, which match Devpost's section order.
- The `x-interview` hints are English only. The app is English, text (R6 and product scope).

## 3. Source reader interfaces

Readers live in `src/sources/`. They are plain async functions that take a `fetch`-like function, so tests pass a fixture fetch and never touch the network. Only the Next.js server routes call them with the real `fetch`.

```ts
type SourceError =
  | { kind: "bad-url" }
  | { kind: "not-found-or-private" }
  | { kind: "rate-limited"; retryAfter?: string }
  | { kind: "network" };

type Result<T> = { ok: true; value: T } | { ok: false; error: SourceError };

interface RepoRef { owner: string; repo: string; url: string }   // url is the canonical form

interface RepoFacts {
  ref: RepoRef;
  isPublic: true;                    // we only read public repos, so a successful read means public
  defaultBranch: string;
  createdAt: string;                 // ISO date from the repository record
  fileList: string[];                // top-level names, as read
  licenseFile?: { path: string; spdxId?: string; osiApproved?: boolean }; // from the GitHub license endpoint
  manifest?: { path: string; text: string };
  hasKiroDir: boolean;
  kiro: { specs: string[]; steering: string[]; hooks: string[] };       // file paths found under .kiro/
  truncated: string[];               // paths whose text was cut at the size limit
}

interface RepoRead {
  facts: RepoFacts;
  documents: { name: string; text: string }[];   // README, LICENSE, manifest and .kiro files (text only)
}

function parseRepoUrl(input: string): Result<RepoRef>;
function readRepo(ref: RepoRef, fetchFn: typeof fetch): Promise<Result<RepoRead>>;
```

Behavior of `readRepo` (R1.2, R1.4):

- It uses the public GitHub REST API with no token: the repository record, the license endpoint, the top-level contents listing, `package.json` (or the first of `pyproject.toml`, `Cargo.toml`, `go.mod`, `pom.xml` found), the README, and a recursive listing of `.kiro/` (specs, steering, hooks).
- Each document is capped at 20,000 characters. A cut file is listed in `truncated` so the app can tell the person.
- Status 404 maps to `not-found-or-private`. Status 403 or 429 with `x-ratelimit-remaining: 0` maps to `rate-limited`. Other failures map to `network`.
- On any `ok: false`, the sources screen shows one plain sentence, for example "I could not read that repo. It may be private. We will do the interview without it." The app then continues as a normal interview (R1.4). A failed read of one optional file (for example no `.kiro/`) is not an error: the fact is simply `false` or empty.

```ts
interface RulesRead {
  documents: { name: string; text: string }[];   // one per rules section
}

function readRulesText(text: string): RulesRead;                              // split on markdown or numbered headings
function readRulesUrl(url: string, fetchFn: typeof fetch): Promise<Result<RulesRead>>;
```

- `readRulesUrl` accepts only `https://*.devpost.com` hosts, fetches the page server-side and strips it to text. Any other host is rejected as `bad-url`, so the route cannot be used to fetch arbitrary addresses. If the page cannot be read, the sources screen asks the person to paste the rules instead.
- Repo and rules text go to the model only through the configured `ModelProvider` (R1.5). No other outbound call carries source text. The routes send nothing to logs.

## 4. Rules checklist data model

Turning prose rules into requirements is the one model-assisted step. It is done once, on the server, with a single `callTool` (`record_requirements`). The model fills in a fixed structure. It does not decide statuses.

```ts
type RepoFactKey = "isPublic" | "hasLicenseFile" | "licenseOsiApproved" | "hasKiroDir" | "hasSpecs" | "hasSteering" | "hasHooks";

type Check =
  | { type: "repoFact"; fact: RepoFactKey }
  | { type: "fieldPresent"; path: FieldPath }                                  // e.g. "/demoUrl"
  | { type: "fieldNumber"; path: FieldPath; op: "lte" | "gte"; value: number }  // e.g. "/videoLengthSeconds" lte 180
  | { type: "fieldDate"; path: FieldPath; op: "onOrAfter" | "onOrBefore"; value: string } // "/startDate"
  | { type: "manual" };                                                         // no check the code can run

interface Requirement {
  id: string;                    // r1, r2, ... in rules order
  text: string;                  // the requirement in plain words
  quote: string;                 // exact rules text it came from
  document: string;              // rules document name the quote is in
  check: Check;
}

type Evidence =
  | { kind: "field"; path: FieldPath }                   // a confirmed field of the record
  | { kind: "repoFile"; path: string }                   // a file the repo reader found
  | { kind: "repoFact"; fact: RepoFactKey };

interface ChecklistItem {
  requirement: Requirement;
  status: "met" | "missing" | "unknown";
  evidence?: Evidence;           // present if and only if status is "met"
  reason?: string;               // short fixed text from code, e.g. "no license file in the repo"
}

function buildChecklist(
  requirements: Requirement[],
  session: Session,
  facts: RepoFacts | undefined,
  schema: LoadedSchema,
): ChecklistItem[];              // pure
```

Validation of the model output (code, in `src/sources/rules.ts`):

1. The input has the `Requirement[]` shape. Otherwise the result is dropped and the app shows "I could not turn the rules into a checklist" and carries on without one.
2. `quote` must appear in the named rules document (same case and whitespace normalization as the skeleton extractor). A requirement without a verifiable quote is dropped.
3. `check.path` must satisfy `schema.hasField`. `check.fact` must be one of `RepoFactKey`. Anything else is replaced by `{ type: "manual" }`.

Status rules in `buildChecklist` (R3.2, R3.3). Only `confirmed` fields count as values. A `proposed` value is not evidence.

| Check | `met` | `missing` | `unknown` |
|---|---|---|---|
| `repoFact` | Fact is true in `RepoFacts`. Evidence is the repo file for `hasLicenseFile`, `hasKiroDir`, `hasSpecs`, `hasSteering` and `hasHooks`, else the fact | Facts exist and the fact is false | No `RepoFacts` (repo not read) |
| `fieldPresent` | Field is `confirmed`. Evidence is the field | Never. An empty field is not proof of absence | Otherwise (empty, proposed, skipped) |
| `fieldNumber` | Field is `confirmed` and the comparison holds | Field is `confirmed` and the comparison fails | Otherwise |
| `fieldDate` | Field is `confirmed` and the comparison holds | Field is `confirmed` and the comparison fails | Otherwise |
| `manual` | Never | Never | Always |

`licenseOsiApproved` is `met` only when the license endpoint reported an `osiApproved` SPDX id. A license file with no recognized id is `unknown`, because the code cannot tell. Date comparison is on `YYYY-MM-DD` strings. The model never sets a status, so `met` always has evidence (R3.2). Evidence is also re-checked by a function `evidenceExists(item, session, facts)` used in the property test of task 4: a `met` item must point to a confirmed field, a path in `facts`, or a true fact.

`unknown` items with a `fieldPresent`, `fieldNumber` or `fieldDate` check on an empty field name the field to ask about (R3.4, section 1). `manual` items are shown as `unknown` with the text "Check this one yourself". The checklist is recomputed on every screen render, because it is cheap and pure.

The checklist Markdown is a table: status, requirement text, and evidence or reason.

## 5. Story draft and claim check

### Draft generation (R4.1, R4.2, R4.4)

- The draft route accepts a session only when `step` is `approved` and the recomputed hash equals `approval.hash`. Otherwise it returns an error (R4.1).
- The model gets one `complete` call (free text, never state). The system prompt is built by code and contains: the approved record as JSON (confirmed values only), the Devpost section order, and these instructions: write only from this record; use no number, name, URL or tool that is not in it; if a section's field is absent, leave that section out; plain words; no em dashes; first person plural unless the record says otherwise.
- The draft is a list of sections, one per record field that maps to a Devpost heading, so the code knows which record field fed which section. The model returns the body text per section as a `callTool` result (`record_story`: `{ sections: { field: string; text: string }[] }`). The text is shown to the person. It is not applied to state.
- A post-pass removes em dashes mechanically (replace with a comma or period split) and reports any removed ones, so the copy rule (R4.4) is enforced by code and not only by the prompt.
- The draft is held in the browser next to the session. Editing replaces the text. After an edit the claim check runs again on the edited text (R4.5).

### Claim check (R4.3)

`checkClaims(text: string, record: unknown): ClaimFlag[]` is pure.

```ts
interface ClaimFlag {
  kind: "number" | "url" | "name";
  text: string;           // the offending token as written
  sentence: string;       // the sentence that contains it
  section?: string;       // record field the section came from, when known
}
```

Steps:

1. **Vocabulary.** Walk the record and collect every string value and every number. Build: the set of normalized numbers, the set of URLs (lowercase, no trailing slash), and the set of lowercase words and word pairs.
2. **Claims in the text.**
   - Numbers: digit sequences (with `,` or `.` inside, and a trailing `%`), and the number words `one` to `twelve`, `hundred`, `thousand`, `million`. Both forms normalize to digits, so `three` matches `3`. A number is supported if its normalized form is in the vocabulary numbers, or appears as a digit sequence inside a vocabulary string (for example `2026` in a date). The single words `one` and `a` used as articles or pronouns are not claims: `one` counts only when followed by a unit or noun that is not `of`, `more`, `that`, `thing`, or when it is part of a numeric phrase. When in doubt, the check does not flag `one`.
   - URLs: `https?://...` tokens and bare `host.tld/path` tokens. A URL is supported if it is in the vocabulary URLs.
   - Names: tokens that start with a capital letter and are not the first word of a sentence, plus tokens with internal capitals (`GitHub`, `TypeScript`), plus capitalized runs of two or more words. A name is supported if its lowercase form appears in the vocabulary words or pairs. A small fixed allowlist covers words the app itself introduces: `Devpost`, `Kiroween`, and the category names and tool names that appear in the schema `title` and `enum` values. The first word of a sentence is checked only when it is not a common English word from a built-in stoplist, which keeps the false-positive rate low.
3. **Output.** Each unsupported claim becomes a `ClaimFlag` with its sentence. Sentences are split on `.`, `!`, `?` and newlines, with a rule that `.` inside a number or URL is not a split.

The review screen shows the flagged sentences above the draft and highlights the token. Export is allowed after the person has seen the flags, and the exported Markdown does not hide them: the person either edits the sentence, or presses "Keep this sentence", which records the flag as acknowledged in browser state (R4.3). A false positive costs one click. A missed claim is the worse failure, so the check errs on the side of flagging.

Known limit: a claim that rephrases a record fact in a wrong way (the right words in a false sentence) cannot be detected by token matching. The prompt rule, the record-only input and the person's review cover that. The design does not claim more.

Tests (task 5): a fake provider returns a draft with an invented number, URL and product name, and each is flagged; a draft built only from record words yields no flags; a fast-check property says that inserting a digit sequence not present in the record into any draft always adds a number flag.

## 6. Web app and API routes

Next.js App Router in `apps/devpost-writer/app/`. The session and the draft are stored in the browser (`localStorage`, one key per project) (R6.3). Planner, summary, checklist, claim check and exporters are pure and run in the browser. Only calls that need a secret or an outside host go through server routes.

Screens (R6.2):

1. **Sources** (`/`): repo URL, rules (paste or Devpost URL), "Read" button. Shows what was read, or the plain-words error for each source (R1.4).
2. **Interview** (`/interview`): chat. The planner's questions are shown one to three at a time. A `confirm` question shows the value and the document name. Skip, back and change are available (product principles).
3. **Review** (`/review`): approval summary (from `summary.build`), checklist, draft with flags, edit box, export buttons. Export buttons stay disabled until the session is `approved`.

Server routes (all `POST`, JSON, no database, no answer text in logs):

| Route | Body | Returns | Notes |
|---|---|---|---|
| `/api/github/read` | `{ repoUrl }` | `Result<RepoRead>` | Calls `readRepo` with real `fetch`. No token |
| `/api/rules/read` | `{ text }` or `{ url }` | `Result<RulesRead>` | URL host limited to `*.devpost.com` |
| `/api/rules/parse` | `{ documents, schemaPaths }` | `{ requirements }` | One `callTool`, then the validation in section 4 |
| `/api/interview/extract` | `{ session, reply }` | `{ session }` | Runs the skeleton `extract` with the provider. The session passes through, nothing is stored |
| `/api/draft` | `{ session }` | `{ sections }` | Checks `approved` and the hash, then one `callTool`. The claim check runs in the browser and again on export |

Route rules:

- Request bodies are capped (for example 200 KB) and checked for shape before use. Errors name the problem, never echo values.
- The provider comes from one server module: `BedrockProvider` by default (credential chain, model `us.anthropic.claude-sonnet-4-6`, region `us-east-1`), and `FakeProvider` loaded from `samples/` when `DEVPOST_PROVIDER=fake` (R6.4). No keys in code.
- Routes are stateless. Nothing is written to disk or a database. Logs carry route name, status and timing only.
- Export (browser): `toDevpostMarkdown`, `toChecklistMarkdown` and `toJson`. Each calls the skeleton exporter, which throws `ExportError("changed-since-approval")` when the hash differs, so a changed record cannot be exported (R5.2). `toDevpostMarkdown` writes the sections in schema `order` with the draft text if there is one, and falls back to the confirmed field text if there is no draft.

## 7. Testing approach

- Schema test (task 2): load with `loadSchema`, one valid and invalid record, tagline limit.
- Source readers: recorded GitHub API fixtures passed as the `fetchFn`; cases for private repo, rate limit, missing license, missing `.kiro/`, truncation.
- Checklist: table tests per check type, and the fast-check property that `met` implies existing evidence (`evidenceExists`).
- Claim check: described in section 5.
- Export: Markdown section order and refusal after a changed value.
- End to end (task 8): a sample session of this repo with the fake provider, from sources to export.

## 8. Decisions to confirm

- The repo URL match is done by swapping a `const` into a copy of the schema at runtime, with no engine change. The cost is that a differently written URL (for example with `.git`) is rejected and re-asked, not normalized.
- `videoLengthSeconds` and `startDate` are added to the schema beyond the R2.1 list so that two rules can be checked from confirmed values.
- The claim check flags on token matching and accepts false positives. Flags are shown, not blocking, and the person can keep a sentence.
- Repo facts such as "has a license file" count as evidence for `met` without a person's confirmation, because they are facts about a source and not answers. Values that fill the record still need confirmation.
- Only `*.devpost.com` URLs are fetched for rules. Rules hosted elsewhere must be pasted.
