# Requirements: finca-report

## Introduction
A web app built on `skeleton/` that interviews a farmer after a day in the field and turns the answers into a dated field report. The farm in mind is a small cacao and fruit farm in the tropics. The farmer is tired, often has dirty hands, and speaks Spanish. So the main way to answer is by voice: the browser turns speech into text, and typing works too. The interviewer asks what happened on each plot, checks the numbers, and exports a report the farmer approves.

This is the third Skeleton Crew app. It must reuse the same skeleton as devpost-writer and tour-onboarding with no engine changes: a new schema, prompts and skin only. If something cannot be done that way, that is a skeleton bug and gets fixed in `skeleton/` with tests.

## Requirements

### 1. Language and voice
**User story:** As a farmer, I talk to the app in Spanish and it writes down what I said.
1. Questions, the summary and the report SHALL be in Spanish. English SHALL be available as a second language for the questions and the report.
2. Voice input SHALL use the browser Web Speech API, with `es-PA` first and `es-419` as the fallback when `es-PA` is not supported.
3. No audio SHALL leave the device. Only the transcript text SHALL be sent to the model.
4. The person SHALL see the transcript before it is sent and SHALL be able to correct it.
5. IF the browser has no speech recognition, the microphone is denied, or recognition fails, THEN the app SHALL fall back to a text box and say so in plain Spanish. Typing SHALL always work, even when voice works.

### 2. Schema
**User story:** As a farmer, I get asked what matters for my farm record, and nothing else.
1. `apps/finca-report/schema.json` SHALL be JSON Schema draft 2020-12 with an `x-interview` hint on every field, in Spanish first and English second.
2. The schema SHALL cover: report date; plots visited (name or code); work done per plot (pruning, harvest, weeding, planting, fertilising); harvest amounts with units; pests or diseases seen, with the plot and a severity; weather; workers and hours worked; inputs used (name, amount, unit); problems; next actions.
3. Work done SHALL be an array per plot, each entry naming one of the five work types.
4. Severity SHALL be one of a fixed list (none, low, medium, high).
5. Fields that hold personal data (worker names) SHALL be marked sensitive in `x-interview`.

### 3. Cross-field checks
**User story:** As a farmer, the app catches a slip in a number before it goes in my record.
1. Hours per worker SHALL be at most 14 for one day. A higher value SHALL be flagged and the person asked to confirm or correct it.
2. A harvest amount SHALL need a unit (for example kg, lb, quintal, sack, crate). An amount without a unit SHALL stay incomplete and become a question.
3. An input amount SHALL need a unit in the same way.
4. A plot named in work done, harvest or pests SHALL be one of the plots visited. Otherwise the app SHALL ask whether the plot was visited.
5. The report date SHALL be a valid date and SHALL NOT be in the future.

### 4. Conflicts and vague answers
**User story:** As a farmer, the bot checks me when my answers do not agree.
1. IF the person gives two different values for the same fact (for example 40 kg of cacao, later "were 50 kilos") THEN the field SHALL become `conflict` and the bot SHALL ask which is right (skeleton req 4.3).
2. Vague answers ("a lot", "a few sacks", "some bugs") SHALL get a concrete proposed value that the person confirms (skeleton req 4.5).
3. The bot SHALL never invent an amount, a severity, a pest name or a weather detail. An unanswered field stays empty or skipped.
4. A spoken date such as "today" or "yesterday" SHALL be stored as a full date and confirmed with the person.

### 5. Interview flow
**User story:** As a farmer, I can answer at my own pace.
1. The bot SHALL ask a few questions at a time, in short plain Spanish.
2. The person SHALL be able to skip a question, go back, and change an answer at any point.
3. The bot SHALL go through the plots one by one, asking the work, harvest and pests for each plot before the next.
4. A saved session SHALL be resumable on the same device.

### 6. Approval and export
1. The approval summary SHALL be built by code from the stored answers, never written freely by the model (skeleton req 5).
2. Export SHALL produce: the approved record as JSON; a dated Markdown field report with one section per plot and a day totals section; and a short plain text version for WhatsApp.
3. The file name and the report title SHALL carry the report date.
4. All exports SHALL be built by code from the approved record (templates), not written by the model.
5. Export SHALL refuse if the record changed after approval.

### 7. Web app
1. Next.js App Router app in `apps/finca-report/`, deployed on Vercel, mobile-first (farmers will use a phone, often outdoors).
2. Screens: start (date and language), interview (chat with a large microphone button and a text box), review (summary per plot, export buttons, copy-to-clipboard for the WhatsApp text).
3. The session SHALL be stored in the browser. The server SHALL not persist answers or audio, and nothing SHALL be logged with answer text.
4. Sample data SHALL use a fictional farm and fictional workers, never a real person or business.

### 8. Reuse proof
1. The app SHALL import the skeleton package only through its public API, and SHALL add no engine code.
2. A test SHALL load `apps/finca-report/schema.json` with the skeleton loader and check the cross-field rules.
3. The app README SHALL list what was written for this app (schema, prompts, skin, templates) and confirm no engine code was added.
