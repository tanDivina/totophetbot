# Tasks

- [ ] 1. Write `design.md` in this folder: how the app uses the skeleton (no engine forks), the source reader interfaces, the rules checklist data model, the story-draft claim check, and the API routes.
- [ ] 2. `apps/devpost-writer/schema.json` with `x-interview` hints (req 2). Validate it with the skeleton loader in a test.
- [ ] 3. GitHub repo reader (README, license, file list, manifest, `.kiro/`) with provenance, and error handling for private repos and rate limits (req 1). Tests use recorded fixtures, no network.
- [ ] 4. Rules reader: pasted text or Devpost URL to a list of checkable requirements; code-built checklist with met/missing/unknown and evidence (req 3). Property-based test: a requirement is `met` only if its evidence exists in the record or sources.
- [ ] 5. Story draft after approval, plus the claim check that flags numbers, URLs and product names not found in the approved record (req 4). Test with a fake provider that inserts a made-up number.
- [ ] 6. Markdown + JSON export in Devpost section order (req 5).
- [ ] 7. Next.js app: sources, interview and review screens; session in localStorage; server routes for model and GitHub only (req 6).
- [ ] 8. Sample session using this repo, end-to-end test with the fake provider, deploy to Vercel, and fill in `apps/devpost-writer/README.md`.
