# Design: finca-report

This design covers the requirements in `requirements.md`. Requirement numbers appear as `R<section>.<item>`. Skeleton requirements appear as `skeleton R<section>.<item>`. Names such as `loadSchema`, `Session` and `checkRecord` come from `.kiro/specs/skeleton-core/design.md`. The layout follows `.kiro/specs/tour-onboarding/design.md`.

A farmer finishes a day in the field and tells the app what happened, by voice in Spanish or by typing. The interviewer asks until the required fields are known, shows a summary the farmer approves, and exports a dated field report. The model scenario is a small cacao and fruit farm in the tropics.

The app is a schema, prompts, export templates and a web skin with voice input. It adds no engine code. **No skeleton engine code changes for this app.** Where something cannot be done that way, the skeleton gets fixed and tested in `skeleton/`, not worked around here.

## 1. Files this app owns

```
apps/finca-report/
  schema.json            the data shape, hints and cross-field rules
  src/prompts/           Spanish and English prompt text for the extractor
  src/export/            pure functions: markdown and json (dated report)
  src/labels.ts          field labels and fixed phrases per language (es, en)
  src/voice/             browser speech input wrapper (pure logic, no UI)
  app/                   Next.js App Router skin: interview, voice button, review
  samples/               fictional sample sessions
  test/
```

Everything imports `@totophetbot/skeleton` through its public entry point only. Deep imports such as `@totophetbot/skeleton/src/...` are not allowed, and a test greps the app source to check that.

`package.json` is modelled on `apps/tour-onboarding/package.json`: name `@totophetbot/finca-report`, a dependency on `@totophetbot/skeleton`, and `vitest` for tests.

## 2. Schema shape

The root has the required properties `reportDate`, `plots`, `weather` and `workers`, plus optional `pests`, `inputs`, `problems` and `nextActions`. Objects are containers and arrays of objects are repeated groups, as in skeleton design section 2. After the last plot is `confirmed` or `skipped`, the planner asks "is there another plot?" and a yes adds an item to `Session.arrays["/plots"]`.

### Fields

| Field | Type and rule | Required |
|---|---|---|
| `reportDate` | string, `format: date` (`YYYY-MM-DD`) | yes |
| `plots` | array of plot objects, `minItems: 1` | yes |
| `plots[].name` | string, the plot as the farmer calls it ("lote del rio") | yes |
| `plots[].work` | array of enum: `pruning`, `harvest`, `weeding`, `planting`, `fertilising`, `other`, unique, at least 1 | yes |
| `plots[].workNotes` | string | no |
| `plots[].harvest` | array of `{ crop, amount, unit }` | no |
| `plots[].harvest[].crop` | string ("cacao", "banano") | yes |
| `plots[].harvest[].amount` | number, greater than 0 | yes |
| `plots[].harvest[].unit` | enum: `kg`, `lb`, `quintal`, `sack`, `unit`, `box` | yes |
| `pests` | array of `{ plot, kind, name, severity, notes }` | no |
| `pests[].kind` | enum: `pest`, `disease` | yes |
| `pests[].name` | string ("monilia", "escoba de bruja") | yes |
| `pests[].severity` | enum: `low`, `medium`, `high` | yes |
| `weather` | object: `summary` enum (`sunny`, `cloudy`, `rain`, `heavy-rain`, `mixed`), `notes` string | `summary` yes |
| `workers` | array of `{ name, hours }`, `minItems: 1` | yes |
| `workers[].hours` | number, greater than 0, at most 14 | yes |
| `inputs` | array of `{ name, amount, unit, plot }` | no |
| `problems` | array of strings | no |
| `nextActions` | array of strings | no |

Decisions behind the table:

- **Normalized storage.** Values are stored in a form that does not depend on the language of the answer: English enum values, ISO dates, numbers for amounts and hours. The extraction prompt tells the model to normalize into these forms. The schema rejects anything else, so a value that is not normalized fails `validateField` and is asked again. The review screen and exports show the Spanish or English label from `labels.ts`.
- **Date is asked, not assumed.** The model must not take today's date from the clock when the farmer did not say it. The skin may offer the device date as a proposed value shown to the farmer. It is stored as `proposed` and confirmed (no invented answers, per the product rules). A phrase such as "ayer" is resolved by the prompt against a reference date the skin passes in, as `inferred` with an `assumption`, and the farmer confirms.
- **Amounts have no defaults.** The schema has no `default` anywhere. A missing amount stays `empty` and becomes a question. Vague words ("un monton", "como diez") are not turned into numbers silently. "Como diez" can be proposed as `10` with `certainty: "inferred"` and `assumption: "como diez read as 10"`, and the farmer confirms. "Un monton" gets no number and the planner asks.
- **Local units are listed.** `quintal` and `sack` are common farm units. A unit not in the list fails validation and is asked again. The person can say "otro" and the answer stays a question rather than a guess. Convert-to-kg is not done, because the conversion differs by crop and region.
- **Workers are named by first name or nickname.** `name` is a plain string. Personal data stays in the session (see section 7).
- **Plot references.** `pests[].plot` and `inputs[].plot` are strings. A rule checks they match a name in `plots[].name` where that can be expressed (section 3). Otherwise the review screen shows them as typed.
- **Every leaf field has an `x-interview.question` in `es` and `en`, Spanish first.** The object lists `es` before `en`, and `pickText` uses the session language, so the order is a convention for readers. Examples are given in both languages where they help. Each field has an `order`: date, plots, work per plot, harvest, pests, weather, workers and hours, inputs, problems, next actions. Hints are written for a tired person after a day in the field: short, plain, one question per field. Each field also has `sensitivity`: worker names and notes are `personal`, the rest `normal`.
- **Hints are never a map at the point of use.** The planner and the extraction prompt call `pickText` with the session language, so a regional tag such as `es-PA` or `es-419` falls back to `es`.

Example of a field with hints:

```json
"hours": {
  "type": "number",
  "exclusiveMinimum": 0,
  "maximum": 14,
  "x-interview": {
    "order": 61,
    "question": {
      "es": "Cuantas horas trabajo cada persona hoy?",
      "en": "How many hours did each person work today?"
    },
    "examples": {
      "es": ["Juan 8 horas, Maria 6"],
      "en": ["Juan 8 hours, Maria 6"]
    },
    "sensitivity": "normal"
  }
}
```

## 3. Cross-field checks

| Rule | Where | How the skeleton handles a failure |
|---|---|---|
| Hours per worker at most 14 | `maximum: 14` on `workers[].hours` | A proposed value that fails is not stored and the field is flagged `"value"`. The question is asked again with the limit in the hint. |
| Hours greater than 0 | `exclusiveMinimum: 0` | Same as above. |
| A harvest amount needs a unit | `dependentRequired: { "amount": ["unit"] }` on the harvest item, and `unit` is also `required` | `checkRecord` flags `/plots/N/harvest/M/unit` as `invalid: "rule"`. The planner asks it as `fix-invalid` ("en que unidad? kilos, libras, quintales..."). A reply of "50" with no unit stores the amount as `proposed` and asks for the unit. |
| A unit needs an amount | `dependentRequired: { "unit": ["amount"] }` | Same path, flagged on `amount`. |
| Amount greater than 0 | `exclusiveMinimum: 0` on `amount` | The value is not stored, the field is flagged `"value"`. A farm with no harvest that day leaves `harvest` skipped. |
| A date is a real date | `format: date` | Ajv with formats rejects "2026-02-30". |
| Pest or input plot is a known plot | `enum: { "$data": "/plots/0/name" }` is not usable across array items, so the check is done by the skin | See below. |

The `$data` pointer in a relative form can reach siblings and parents, but not "any item of another array". So "a pest plot must be one of the visited plots" is not a schema rule. This is a skin decision: the pest and input questions list the plot names already given and the extractor prompt asks the model to use one of them. A name that matches none is still stored as typed, since it is the farmer's own word, and the review screen shows it. This needs no engine change.

A changed value is a different case from a failed rule. "Ocho horas" and later "diez horas" for the same worker is a `conflict`, and the bot asks which is right (skeleton R4.3). The rules above only fire on a value or record that is invalid by itself.

When a `dependentRequired` rule fails, the skeleton flags the missing field, not the present one. The question for `fix-invalid` shows the value that is there ("Dijiste 50 de cacao. En que unidad?"). This is read from the session by the skin template.

## 4. Voice input skin

Voice is an input method of the web skin. The engine sees only text, exactly as if the farmer had typed it.

- **API.** The browser Web Speech API (`SpeechRecognition`, or `webkitSpeechRecognition` where that is the name). It is used in the browser only. No server code touches audio.
- **Language order.** The wrapper tries `es-PA` first, then `es-419` (Latin American Spanish), then the browser default `es`. If the browser throws `language-not-supported` for a tag, the wrapper moves to the next tag and starts again. If the farmer chose English, it uses `en-US`. The tag in use is shown on screen.
- **What leaves the device.** Only the transcript text, after the farmer sees it, goes to the server route. The app never records, stores or uploads audio. The wrapper does not use `MediaRecorder`, and a test greps `src/` and `app/` for `MediaRecorder`, `getUserMedia` and `Blob` uploads to check that. The page says so in plain words on the voice button: "Tu voz se convierte en texto en tu dispositivo. Solo el texto se envia." This text must be checked against how the browser works. Some browsers (notably Chrome) may send audio to the speech service of the browser vendor. The note on screen therefore says "el navegador convierte tu voz en texto" and the README tells the truth: the app sends no audio, but the browser's own speech service is outside the app's control. This is listed in section 9.
- **Flow.** Push to talk. The farmer taps the microphone button, speaks, taps again (or stops speaking). Interim results fill the text box live. The final transcript stays in the box, editable. The farmer reads it, fixes mistakes, and taps Send. Nothing is sent without that tap. Transcription mistakes with farm words ("monilia", "quintal") are common, so the review before sending is part of the design, not an extra.
- **Typed fallback.** The text box is always there. If `SpeechRecognition` does not exist, the microphone permission is denied, the network fails, or recognition errors, the microphone button is disabled with a one-line reason in the session language and the text box keeps working. The interview never depends on voice.
- **Wrapper shape.** `src/voice/recognizer.ts` exposes `createRecognizer(win, langs, handlers)` where `win` is the window object (a fake in tests). It returns `{ start, stop, supported }` and calls `onInterim(text)`, `onFinal(text)` and `onError(code)`. It has no React in it, so the language fallback and error mapping are unit tested without a browser.
- **Reading questions aloud** is not part of this version.

## 5. How the skeleton is reused

The app runs the loop from skeleton design section 1: `planner.next`, show questions, take a reply, `extract.run`, repeat, then `checkRecord`, then `summary.build`, then approve, then export. Nothing in that loop is replaced.

| Skeleton part | What this app gives it |
|---|---|
| `loadSchema`, `validateField`, `checkRecord` | `schema.json` with the rules in section 3. |
| `planner` | Order and grouping come from `x-interview.order`. Up to 3 questions per turn. After each plot, the planner asks for another plot. Optional groups (`pests`, `inputs`) are asked once, and a skip closes the whole group. |
| `extract` | Prompts in `src/prompts/` (one per language) with the field list and the normalization rules. The reply text is the transcript or typed text. The model returns structured proposals with `quote` copied from the reply. |
| `summary` | `Summary.rows` built by code from stored answers. The model never writes the summary. The summary has a content hash, and approval is tied to it. |
| exporters | `toJson` from the skeleton for JSON. The Markdown report is a pure template function in `src/export/` that runs after the skeleton export guard. |
| `ModelProvider` | The Bedrock provider in the app route, the scripted fake provider in tests. |
| `serialize`, `resume` | Save and resume in `localStorage` after each turn. A schema id check discards an older saved session. |

Skip, back and change are the skeleton transitions `skip`, `reopen` and `change`. A Skip control sits on every question and a Back control calls `reopen` on the last answered field.

Why no engine code is needed:

- Repeated groups (plots, workers, pests, inputs) are arrays of objects, which the skeleton supports.
- The cross-field rules are Ajv keywords (`dependentRequired`, `maximum`, `$data` where it applies).
- Voice is a different way to produce the reply string, so it sits in the skin.
- A dated report is a template over the approved record.

If a gap turns up while building, the fix goes in `skeleton/` with tests, and the app README says so.

## 6. Report output

Exporters are pure, take the approved `Summary.record` plus a language, and never call a provider. Each one first calls the skeleton export guard, so an unapproved or changed record throws `ExportError` and no text is produced.

```ts
exportJson(session, schema): string          // skeleton toJson, the approved record
exportMarkdown(session, schema, lang): string // the dated field report
reportFileName(record): string               // "informe-finca-2026-03-14.md" or "field-report-2026-03-14.md"
```

The record holds only `confirmed` values. A `skipped` or `empty` field is absent, so the template prints a line only when its field exists. No placeholder text, no "no data" lines.

### Markdown report

```
# Informe de campo: {reportDate formatted}

## Clima
{weather.summary label}. {weather.notes}

## Lotes
### {plots[].name}
- Trabajo: {work labels joined}
- Notas: {workNotes}
- Cosecha: {amount} {unit} de {crop}

## Plagas y enfermedades
- {name} ({kind label}) en {plot}: gravedad {severity label}. {notes}

## Personal
| Persona | Horas |
|---|---|
| {name} | {hours} |

Total de horas: {sum of hours}

## Insumos
- {name}: {amount} {unit} en {plot}

## Problemas
- {item}

## Proximas acciones
- {item}
```

Rules:

- The date in the title comes from `reportDate` only, formatted with `Intl.DateTimeFormat` in the session language. Today's date is never inserted by the exporter.
- Headings and labels come from `labels.ts`, one table per language, with a test that both tables have the same keys. The English headings are "Field report", "Weather", "Plots", "Pests and diseases", "Workers", "Inputs", "Problems" and "Next actions".
- Free-text values (names, notes, problems) are exactly what the person said, in their language. The app does not translate them, because translation needs a model and exports are built by code (see section 9).
- Totals are computed by code from stored values: total hours, and harvest totals per crop and unit when the units match. Totals across different units are not added.
- A section whose data is absent is left out whole, including its heading.
- The file name uses `reportDate`, so reports from different days do not overwrite each other.
- Per the product copy rules, no em dashes appear in any generated text.

### JSON output

The skeleton `toJson` of the approved record, with `reportDate` as the first key. It validates against `schema.json`. No extra fields are added by the app.

## 7. Interview flow and review screen

- **Language.** The first screen offers Español (default) and English. It sets `Session.language` to `es` or `en`. Voice tags follow the choice (section 4).
- **Interview.** A chat view with up to 3 questions per turn, rendered from `Question` objects. `confirm` questions show the proposed value with its assumption and Yes and Change buttons. `resolve-conflict` questions show both values with a button for each. The text box and microphone button sit at the bottom.
- **Review.** One section per plot built from `Summary.rows`, then weather, workers, and the rest. An Approve button. After approval: Download Markdown and Download JSON. Export buttons are enabled only after approval, and any edit made after approval disables them until the person approves again.
- **Mobile first.** One column, large tap targets, the input fixed at the bottom, no hover-only controls. Phones in the field are the main device, so the layout is tested at 360 px width. No stock icon sets or emoji as icons: the microphone button is a drawn shape with a text label.
- **Privacy.**
  - The `Session` lives in the browser (`localStorage`). The server route receives the session and the reply, calls the model, and returns the new session. It stores nothing.
  - No answer text, transcript text or worker name is written to any log, on the server or in the browser console. Logs may hold event names, field paths, counts and error codes. A test runs a full fake interview with a spy on `console` and checks that no answer string appears in any logged call.
  - Audio is never captured by the app (section 4).
  - Sample data is fictional: the farm "Finca Los Higuerones" and workers with made-up first names.

## 8. Testing approach

- `test/schema.test.ts`: loads `schema.json` with `loadSchema`. Accepts a complete record and a minimal one. Rejects hours of 15, hours of 0, a harvest amount without a unit, a unit without an amount, an unknown unit, and a bad date. Checks that every leaf field has an `es` and an `en` question, that `es` comes first in the object, and that `es-PA` and `es-419` fall back to `es`.
- Prompt tests with the fake provider: a reply that gives a date as "ayer", a harvest amount with no unit (expects a `fix-invalid` question for the unit), a vague amount ("un monton", expects no stored number), and a changed hours value (expects a `conflict`).
- Voice wrapper tests with a fake window: tries `es-PA` then `es-419` then `es`, falls back when `language-not-supported` is raised, maps permission denied to the typed fallback, and never touches `MediaRecorder`.
- Export tests: unit tests for the Markdown template, a fast-check property that every confirmed field appears in the Markdown and no skipped one does, a test that an unapproved session throws `ExportError`, and a test of `reportFileName`.
- No test needs a network or credentials. The only model path in tests is the scripted fake provider.
- A test scans `apps/finca-report/{src,app,test}` for imports that reach into the skeleton package path, and for em dashes.

## 9. Decisions to confirm

- Voice privacy: the app sends no audio and only sends transcript text to the model. The browser's own speech recognition may use a vendor service, which the app cannot control. The README and the voice button say this plainly. Confirm that this wording is acceptable.
- Language tag order is `es-PA`, then `es-419`, then `es`. The first one the browser supports wins.
- Free-text values stay in the language the person used. A translated report would need a model step after approval, which conflicts with "built by code".
- Units are a fixed list and no conversion is done. Totals are only added when units match.
- "Pest plot must be a visited plot" is a skin hint, not a schema rule, because `$data` cannot match against items of another array.
- The report date is always confirmed by the farmer. The device date may be proposed, never stored as confirmed.
- `@totophetbot/skeleton` resolves through its `dist/` build, so the skeleton must be built once before the app tests run.
