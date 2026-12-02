# Tasks

- [x] 1. Write `design.md` in this folder: schema shape (operator + tours array), language handling, the export templates, and how the app reuses the skeleton without engine changes.
- [x] 2. `apps/tour-onboarding/schema.json` with `x-interview` hints in English and Spanish and cross-field checks (min/max group, currency, times) (req 2). Validate with the skeleton loader in a test.
- [x] 3. Prompts for English and Spanish; fake-provider tests for a mixed-language reply, a group-size conflict and a vague start time (req 1, 3).
- [x] 4. Code-built exports: JSON, Markdown listing, WhatsApp text, schema.org `TouristTrip` JSON-LD (req 4). Property-based test: every confirmed field appears in the Markdown export, and no skipped field does.
- [x] 5. Next.js mobile-first app: language pick, interview, review with copy and download; session in localStorage (req 5).
- [x] 6. Fictional sample operator with two tours, CLI run test, deploy to Vercel, and fill in `apps/tour-onboarding/README.md` with the reuse proof (req 6).
