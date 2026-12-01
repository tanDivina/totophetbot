# Requirements: tour-onboarding

## Introduction
A web app built on `skeleton/` that interviews a small tour operator, in English or Spanish, and turns their answers into a booking-ready tour listing. Many small operators run their business on WhatsApp and have never written down their own meeting point, group size or cancellation rules in one place. The interviewer gets all of it out of them, catches contradictions, and exports a listing they approve.

This is the second Skeleton Crew app. It must reuse the same skeleton as devpost-writer with no engine changes: a new schema, prompts and skin only. If something cannot be done that way, that is a skeleton bug and gets fixed in `skeleton/` with tests.

## Requirements

### 1. Language
**User story:** As a tour operator, I answer in Spanish or English, whichever I am comfortable with.
1. The person SHALL pick English or Spanish at the start; questions, the summary and the listing SHALL be in that language.
2. The person SHALL be able to answer in either language regardless of the chosen one; extracted values SHALL be stored normalized (numbers, times, currency codes).

### 2. Schema
**User story:** As a tour operator, I get asked everything a guest needs to book, and nothing that does not matter.
1. `apps/tour-onboarding/schema.json` SHALL cover the operator (business name, contact channel, languages spoken, payment methods accepted) and an array of tours.
2. Each tour SHALL cover: name, short description, duration, days and start times, meeting point (with directions or map link), pickup options, price per person with currency, children's price or age rules, minimum and maximum group size, what is included, what is not included, what to bring, fitness or accessibility notes, weather policy, cancellation policy.
3. Max group size SHALL be greater than or equal to min group size; price SHALL be a positive number with an ISO currency code; start times SHALL be valid times.

### 3. Conflicts and vague answers
**User story:** As a tour operator, the bot catches my mistakes before a guest does.
1. IF the person gives two different values for the same fact (for example max group 8, later "we can take 10") THEN the field SHALL become `conflict` and the bot SHALL ask which is right (skeleton req 4.3).
2. Vague answers ("early morning", "about two hours", "cheap") SHALL get a concrete proposed value that the person confirms (skeleton req 4.5).
3. The bot SHALL never fill a policy (cancellation, weather, children) from typical industry practice; an unanswered policy stays empty or skipped.

### 4. Export
1. Export SHALL produce: the approved record as JSON; a Markdown listing per tour for a website or OTA; a short WhatsApp-ready text per tour (plain text, no Markdown); and schema.org `TouristTrip` JSON-LD per tour.
2. All exports SHALL be built by code from the approved record (templates), not written by the model.
3. Export SHALL refuse if the record changed after approval.

### 5. Web app
1. Next.js App Router app in `apps/tour-onboarding/`, deployed on Vercel, mobile-first (operators will use a phone).
2. Screens: language pick, interview (chat), review (summary per tour, export buttons, copy-to-clipboard for the WhatsApp text).
3. The session SHALL be stored in the browser and the server SHALL not persist answers.
4. Sample data SHALL use a fictional operator, never a real business.

### 6. Reuse proof
1. The app SHALL import the skeleton package only through its public API.
2. A test SHALL run the same skeleton CLI (`npx totophetbot interview apps/tour-onboarding/schema.json`) with the fake provider to show the schema works without the web skin.
3. The app README SHALL list what was written for this app (schema, prompts, skin, templates) and confirm no engine code was added.
