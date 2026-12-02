# Design: tour-onboarding

This design covers requirements 1 to 6 in `requirements.md`. Requirement numbers appear as `R<section>.<item>`. Skeleton requirements appear as `skeleton R<section>.<item>`. Names such as `loadSchema`, `Session` and `checkRecord` come from `.kiro/specs/skeleton-core/design.md`.

The app is a schema, prompts, export templates and a web skin. It adds no engine code (R6). Where something cannot be done that way, the skeleton gets fixed and tested, not worked around here.

## 1. Files this app owns

```
apps/tour-onboarding/
  schema.json            the data shape, hints and cross-field rules (task 2)
  src/prompts/           English and Spanish prompt text for the extractor (task 3)
  src/export/            pure template functions: markdown, whatsapp, json-ld (task 4)
  src/labels.ts          field labels and fixed phrases per language (en, es)
  app/                   Next.js App Router skin: language pick, interview, review (task 5)
  samples/               fictional sample sessions (task 6)
  test/
```

Everything imports `@totophetbot/skeleton` through its public entry point only (R6.1). Deep imports such as `@totophetbot/skeleton/src/...` are not allowed, and a test greps the app source to check that (task 6).

## 2. Schema shape (R2)

The root has two required properties: `operator` (an object) and `tours` (an array of objects with `minItems: 1`). This matches the skeleton model of objects as containers and arrays of objects as repeated groups (skeleton design section 2). After the last tour is `confirmed` or `skipped`, the planner asks "is there another tour?" and a yes adds an item to `Session.arrays["/tours"]`.

### Operator

| Field | Type | Required |
|---|---|---|
| `businessName` | string | yes |
| `contact` | string (WhatsApp number, email or both, as the person gives it) | yes |
| `languagesSpoken` | array of strings, unique | yes |
| `paymentMethods` | array of strings, unique | yes |

`contact` is one string on purpose. Operators give "WhatsApp +593 ... or reservas@..." in one breath, and splitting it would need a guess about the channel.

### Tour

| Field | Type and rule | Required |
|---|---|---|
| `name` | string | yes |
| `description` | string, at most 600 characters | yes |
| `durationMinutes` | integer, at least 1 | yes |
| `days` | array of lowercase English weekday names, unique, at least 1 | yes |
| `startTimes` | array of `HH:MM` 24-hour strings, unique, at least 1 | yes |
| `meetingPoint.place` | string | yes |
| `meetingPoint.directions` | string, a map link or short directions | yes |
| `pickupOptions` | array of strings (free text, "no pickup" is a valid answer) | no |
| `pricePerPerson` | number, greater than 0 | yes |
| `currency` | string, three capital letters (ISO 4217 shape) | yes |
| `childrenPolicy` | string, child price or age rules | no |
| `minGroup` | integer, at least 1 | yes |
| `maxGroup` | integer, greater than 0 and at least `minGroup` | yes |
| `included` | array of strings, at least 1 | yes |
| `notIncluded` | array of strings | no |
| `whatToBring` | array of strings | no |
| `fitnessNotes` | string | no |
| `weatherPolicy` | string | yes |
| `cancellationPolicy` | string | yes |

Decisions behind the table:

- **Normalized storage (R1.2).** Values are stored in a form that does not depend on the language of the answer: weekday enum in English lowercase, `HH:MM` times, duration in minutes, price as a number, currency as a code. The extraction prompt tells the model to normalize into these forms. The schema rejects anything else, so a value that is not normalized fails `validateField` and is asked again.
- **Policies are required but skippable.** Guests need a weather and a cancellation policy, so they are `required`, and the planner asks for them before optional fields. A person who skips one still reaches approval, because the skeleton accepts a `skipped` required field (skeleton design section 3, `checkRecord`). The app never fills a policy from typical industry practice (R3.3). The extraction prompt says so, and the schema has no `default` anywhere. `childrenPolicy` is optional, so it stays `empty` or `skipped` and simply does not appear in the listing.
- **Currency is a pattern, not an enum.** `^[A-Z]{3}$` checks the shape. A full ISO 4217 list would need upkeep and would reject real codes the list lacks. A code with the right shape but no meaning, such as "XYZ", passes. This is a known limit. The review screen shows the code next to the price, so the person sees it.
- **Start times are a pattern.** `^([01][0-9]|2[0-3]):[0-5][0-9]$` rejects "25:00" and "early morning". The vague case is handled by the extractor, which proposes a concrete time as `inferred` and the person confirms (section 3).
- **Group size has two parts.** `minGroup` has `minimum: 1`. `maxGroup` has `exclusiveMinimum: 0` and `minimum: { "$data": "1/minGroup" }`. The relative pointer `1/minGroup` goes up one level from `maxGroup` to the tour object and reads its `minGroup`, so the rule works for every tour in the array. `exclusiveMinimum: 0` matters because `validateField` has no sibling to compare to, and the `$data` rule is not applied there (skeleton design section 2). Without it, a lone `maxGroup` of 0 would pass.
- **No `additionalProperties: false`.** The skeleton extractor only proposes known paths, so the keyword adds nothing here.
- **Every leaf field has an `x-interview.question` in `en` and `es`.** Examples are given in both languages where an example helps. Each field also has an `order`, so questions come in a natural sequence: business first, then name, description, duration, days, times, meeting point, pickup, price, children, group size, inclusions, notes and policies. Hints are written for a person on a phone, in plain words, with one question per field.
- **Hints are never a map at the point of use.** The planner and the extraction prompt call `pickText` with the session language (skeleton design section 2), so a regional tag such as `es-EC` falls back to `es`.

### Cross-field checks

| Rule | Where | How the skeleton handles a failure |
|---|---|---|
| `maxGroup >= minGroup` | `$data` on `maxGroup` | `checkRecord` flags `/tours/N/maxGroup` as `invalid: "rule"`. The planner asks it again as `fix-invalid`. The person can fix either number by changing `minGroup` through `change`, which clears the stale flag at the next `checkRecord`. |
| price greater than 0 | `exclusiveMinimum` on `pricePerPerson` | A proposed value that fails is not stored and the field is flagged `"value"`. |
| currency shape | `pattern` on `currency` | Same as above. |
| times are valid | `pattern` on each `startTimes` item | Same as above. The issue path is `/tours/N/startTimes/I`, which the skeleton maps to the item. |

A `maxGroup` that contradicts an earlier `maxGroup` is a different case from `maxGroup < minGroup`. "Max 8, later we can take 10" is a changed value for one field, so it is a `conflict` and the bot asks which is right (R3.1, skeleton R4.3). The `$data` rule only fires on a whole record that is inconsistent.

When `maxGroup < minGroup` comes up, the skeleton flags only `maxGroup`, but either number may be the wrong one. The question text for `fix-invalid` shows the other field's value (`minGroup`) so the person can pick. This is a skin decision: the review screen and the prompt template read `minGroup` from the session. It needs no engine change.

## 3. Language handling (R1)

- **Choosing the language.** The first screen asks for English or Spanish and sets `Session.language` to `en` or `es`. Nothing is asked before that. The choice can be changed on the interview screen, which only changes `Session.language`. Stored values do not change because they are language independent (section 2).
- **Questions and summary.** The planner returns `hint` and `examples` already resolved for the session language. Fixed phrases ("Is there another tour?", "Which one is right?", the approval screen, buttons) come from `src/labels.ts`, which has one table per language and a test that both tables have the same keys.
- **Answering in either language (R1.2).** The extraction prompt states the chosen language and says the person may reply in English or Spanish or a mix. The model returns values in the normalized forms from section 2, with `quote` copied exactly from the reply. Quotes stay in the original language, which the skeleton quote check allows because it compares the quote to the reply text, not to the value (skeleton design section 9).
- **Prompts.** `src/prompts/` has one prompt file per language. They are plain text templates with slots for the field list and the normalization rules. They are what the extractor receives as its system text. Task 3 writes them and tests a mixed-language reply, a group size conflict, and a vague start time with the fake provider.
- **Vague answers (R3.2).** "Early morning" becomes a proposal such as `06:00` with `certainty: "inferred"` and `assumption: "early morning read as 06:00"`. The skeleton stores it as `proposed` and the next question asks the person to confirm or give another time. The prompt gives examples of what to propose for time of day, duration words and "cheap" (for which it should not guess a price, so it leaves the field out and the planner asks for a number). Whether a vague word has a concrete reading is decided by the prompt and checked by the person, never silently accepted.
- **Language of the listing (R1.1).** Exports use the session language for everything the code writes: headings, weekday names, number and currency formatting (via `Intl`), and fixed phrases. Free-text values (description, policies, inclusions) are exactly what the person said, in the language they said it. The app does not translate them, because translation needs a model and exports must be built by code from the approved record (R4.2). See "Decisions to confirm" below.

## 4. Export templates (R4)

All exporters live in `src/export/`, are pure, and take the approved `Summary.record` plus a language. They never call a provider. Each one first calls the skeleton export guard, so an unapproved or changed record throws `ExportError` and no text is produced (R4.3, skeleton R5.2).

```ts
exportJson(session, schema): string                          // skeleton toJson, the approved record
exportMarkdown(session, schema, lang): string                // one listing per tour
exportWhatsApp(session, schema, lang): { tour: string; text: string }[]
exportJsonLd(session, schema): object[]                      // one TouristTrip per tour
```

The record contains only `confirmed` values. A `skipped` or `empty` field is absent, so each template prints a line only when its field exists. No placeholder text, no "not provided" lines. This is what the task 4 property test checks: every confirmed field appears in the Markdown, and no skipped one does.

### Markdown listing (per tour)

```
# {name}

{description}

- Duration: {durationMinutes formatted, e.g. "3 hours"}
- Days: {days in the session language, joined}
- Start times: {startTimes joined}
- Meeting point: {place}. {directions}
- Pickup: {pickupOptions joined}
- Price: {pricePerPerson} {currency} per person
- Children: {childrenPolicy}
- Group size: {minGroup} to {maxGroup} people

## Included
- {item}

## Not included
- {item}

## What to bring
- {item}

## Good to know
{fitnessNotes}

Weather: {weatherPolicy}
Cancellation: {cancellationPolicy}

Book with {businessName}: {contact}. Payment: {paymentMethods joined}.
```

Headings and labels come from `labels.ts`. A section whose field is absent is left out whole, including its heading. If `directions` is a URL it is written as a Markdown link.

### WhatsApp text (per tour)

Plain text only, no Markdown, so it pastes cleanly into a chat. Blank lines separate blocks and each fact is on its own line:

```
{name}
{description}

Duration: 3 hours
Days: Monday, Wednesday, Saturday
Start: 06:30
Meet at: {place}. {directions}
Price: 35 USD per person
Group: 2 to 8 people
Includes: Guide, Entrance fee, Breakfast
Bring: Water, sun hat

Weather: {weatherPolicy}
Cancellation: {cancellationPolicy}

Book: {contact}
```

Rules: no asterisks, underscores or hash signs added by the template, one line per fact, the same absent-field rule as Markdown. The review screen has a copy button per tour that copies this string exactly.

### schema.org `TouristTrip`

One JSON-LD object per tour, with `@context: "https://schema.org"` and `@type: "TouristTrip"`. Only properties that schema.org defines on `TouristTrip` (through `Trip` and `Thing`) are emitted:

| Record field | JSON-LD |
|---|---|
| `name` | `name` |
| `description` | `description` |
| `startTimes` | `departureTime`, one `Time` string each (an array when there are several) |
| `meetingPoint.place`, `meetingPoint.directions` | `tripOrigin`: a `Place` with `name`, and `hasMap` when `directions` is a URL, otherwise `description` |
| `pricePerPerson`, `currency` | `offers`: an `Offer` with `price` and `priceCurrency` |
| `operator.businessName`, `operator.contact` | `provider`: an `Organization` with `name` |
| `operator.languagesSpoken` | `provider.knowsLanguage` |

Fields with no slot on `TouristTrip` (days, duration, group size, inclusions, policies) are not forced into made-up properties. They appear in the Markdown and WhatsApp exports. Contact is left out of JSON-LD unless it is a plain email or phone, to avoid putting free text into a typed field. Numbers stay numbers. A test checks that the output parses as JSON and that every emitted key is in the allowed list above.

## 5. Interview flow and the review screen (R5)

The app runs the loop from skeleton design section 1: `planner.next`, show questions, take a reply, `extract.run`, repeat, then `checkRecord`, then `summary.build`, then approve, then export. The Next.js app is only a skin on that loop.

- **Language pick.** Two large buttons, English and Español.
- **Interview.** A chat view. Up to 3 questions per turn, rendered from `Question` objects. `confirm` questions show the proposed value and its assumption with Yes and Change buttons. `resolve-conflict` questions show both values with a button for each. A Skip control on each question calls `skip`. A Back control calls `reopen` on the last answered field. All of these are skeleton transitions.
- **Review.** One section per tour built from `Summary.rows`, an Approve button, then Download JSON, Download Markdown (all tours), Download JSON-LD, and per-tour Copy WhatsApp text. Export buttons are enabled only after approval, and any edit made after approval disables them again until the person approves again (R4.3).
- **Storage (R5.3).** The `Session` is saved with `serialize` to `localStorage` after each turn and resumed with `resume`. The server route that runs a turn receives the session and the reply, calls the model through the provider from `createProviderFromEnv()` (the Anthropic API by default since Dec 2, Amazon Bedrock as an option; see `docs/model-providers.md`), and returns the new session. It stores nothing and logs no answer text. A schema id check on resume discards a saved session from an older schema.
- **Mobile first.** One column, large tap targets, the chat input fixed at the bottom, no hover-only controls. No stock icon sets or emoji as icons, per the steering copy rules.

## 6. Reuse proof (R6)

- **Public API only.** `package.json` depends on `@totophetbot/skeleton`. Source files import from that package name only. A test scans `apps/tour-onboarding/{src,app,test}` for imports that reach into the skeleton package path.
- **CLI run (R6.2).** A test runs the skeleton CLI against `apps/tour-onboarding/schema.json` with a fake provider script that answers a short interview, and checks it reaches approval and exports valid JSON. This shows the schema works without the web skin.
- **No engine code.** The app README lists what was written: schema, prompts, labels, export templates, skin. A test lists every file under `apps/tour-onboarding` that has non-test code and checks none of them is a copy of a skeleton module name (`planner`, `session`, `extract`, `summary`). This is a weak check, so the README claim is also reviewed by hand.
- **What counts as an engine gap.** If the app needs the skeleton to behave differently, for example asking which of two group size fields is wrong, the fix goes in `skeleton/` with tests. Section 2 notes one such case that stayed in the skin (showing `minGroup` beside a `maxGroup` question).

## 7. Testing approach

- `test/schema.test.ts` (task 2): loads the schema with `loadSchema`, accepts complete and minimal records, flags `maxGroup < minGroup` on the right array item, rejects bad currency, price and times, checks that every field has an `en` and an `es` question and that `es-EC` falls back to `es`.
- Task 3: fake-provider tests for a mixed-language reply, a group size conflict (8, then 10) and a vague start time.
- Task 4: unit tests per template, plus the fast-check property on Markdown. Tests that `exportJsonLd` output has only allowed keys, and that the WhatsApp text contains none of `*`, `_`, `#` or `[`.
- No test needs a network or credentials. The only model path used in tests is the fake provider.
- Sample data uses the fictional operator "Sendero Verde Tours", with placeholder contact details at `example.com` and a clearly fake phone number.

## 8. Decisions to confirm

- Exports translate fixed text and format numbers, but free-text values stay in the language the person used. A fully translated listing would need a model step after approval, which conflicts with "built by code" (R4.2). Confirm this reading of R1.1.
- `contact` is one free-text string, not a typed phone or email. JSON-LD only includes it when it is a plain email or phone.
- `currency` is checked by shape, not against the ISO 4217 list.
- `weatherPolicy` and `cancellationPolicy` are required but can be skipped. A skipped policy is absent from every export, and the listing does not say the operator has no policy.
- Pickup is an optional list of free-text strings. "No pickup" is stored as an answer, not as an empty value, so the listing can say so.
- `@totophetbot/skeleton` resolves through its `dist/` build (`main` in its `package.json`), so the skeleton must be built once before the app tests run.
