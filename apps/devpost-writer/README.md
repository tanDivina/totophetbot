# devpost-writer

Write your Devpost submission without staring at an empty form.

devpost-writer reads your public GitHub repo and the hackathon rules first. Then it interviews you, but only about what the repo cannot tell it. At the end you get a rules checklist, a Devpost story and exports in Devpost's section order.

It is one of the apps built on the Tot op het Bot skeleton. English, text only.

**Live demo:** https://totophetbot-devpost.vercel.app

## What it does

1. **Sources.** You paste a public GitHub repo link and the hackathon rules. The rules can be pasted text (recommended) or a link to a page on devpost.com. Both are optional. If a source cannot be read (private repo, GitHub rate limit, bad link), the app says so in plain words and carries on as a normal interview. See "Rules: paste or link" below.
2. **Pre-fill.** It reads the README, the license, the manifest (`package.json` or similar) and the `.kiro/` folder. It proposes answers from those repo files only, never from the rules. Each proposed answer shows the file it came from, and you confirm it before it counts.
3. **Interview.** It asks a few questions at a time about what is still missing. You can skip a question and change an answer later.
4. **Rules checklist.** Every rule becomes a line with a status: Met, Missing or Unknown. Met always points to evidence.
5. **Approve.** You see a summary built by code from your confirmed answers, and you approve it.
6. **Story draft.** The model writes the story from the approved answers only. A claim check flags anything in it that is not in your answers.
7. **Export.** Markdown in Devpost section order, the checklist as a Markdown table, and the approved record as JSON.

## Rules: paste or link

Pasting the rules text always works, so it is the recommended way and the first option on the sources screen.

The link mode has a known limit. Measured on Dec 2 2026, devpost.com answers 403 to every request that is not a full browser: `curl` without a browser User-Agent, Node `fetch`, and the live Vercel server. The app does not pretend to be a browser, so in that case the link mode fails and the app says "I could not open that page. Please paste the rules text instead." Nothing else is lost. You paste the text and the interview goes on.

The link mode stays because it still works when Devpost allows the request. Its safety rules are the same either way:

- https only
- devpost.com and its subdomains only, with no credentials and no port
- every redirect is followed by hand, and every hop must pass the same checks

## Try the sample

The sample is this repo writing up itself. Tot op het Bot is the project, and the interview runs from start to finish with no network.

- The GitHub answers are recorded from this repo's own files, in `samples/fixtures/`.
- The rules are invented ("Lantern Jam 2026") and say so at the top. They are not the rules of a real event.
- The model is a scripted fake provider (`samples/totophetbot.script.json`), and the person's replies are in `samples/totophetbot.replies.txt`.
- `samples/totophetbot.session.json` is the approved session that run produces.

What the sample shows:

- The rules become 11 requirements. Before the interview, the repo facts (public repo, OSI license, `.kiro` folder, specs, steering) are already Met, and the answer-based ones are Unknown.
- After approval, 8 are Met, 1 is Missing and 2 are Unknown. The Missing one is the video: the sample says it is 150 seconds long and the invented rules allow 120. The two Unknown ones need a person's eyes.
- Three fields are skipped (`videoUrl`, and the MCP and powers lines of `toolUsage`), so they are absent from the record and the story.
- The scripted story draft contains one made-up number ("3,400"). The claim check flags it, and once the sentence is removed the check passes.

`test/e2e-sample.test.ts` runs the whole sample. To rebuild the recorded GitHub files from the repo, run `node apps/devpost-writer/samples/build-fixtures.mjs` from the repo root. To rewrite the session file from a fresh run, run the end-to-end test with `WRITE_SAMPLE=1`.

## App files and skeleton files

No engine code was added for this app. Everything the interviewer engine does comes from `@totophetbot/skeleton`. This app adds a schema, source readers, a checklist builder, a story prompt, a claim check, exporters and a web skin.

From the skeleton (imported, not changed):

- schema loading and answer validation
- the interview state machine, planner and extractor
- the approval summary and its content hash
- the JSON and Markdown exporters, which refuse to export a changed record
- the model providers and the turn guard

In this app:

| Path | What it is |
|---|---|
| `schema.json` | The Devpost record: fields, limits and question hints |
| `src/sources/` | GitHub repo reader, rules reader, repo link and license parsing |
| `src/checklist/` | Builds the rules checklist from requirements, answers and repo facts |
| `src/story/` | Story prompt, story draft and the claim check |
| `src/export/` | Devpost-ordered Markdown and JSON |
| `src/web/` | The glue the web app needs: saving in the browser, the sources step, route logic, copy text, and a small browser stand-in for the hash function the skeleton uses |
| `app/` | The Next.js pages, components and the five API routes |
| `samples/` | The sample described above |
| `test/` | The tests |

## How claims are checked

The story is the part where a model could say something untrue, so it has three guards.

- **Approved answers only.** The draft route refuses unless your answers are approved and unchanged since approval. The model sees the approved record and nothing else, and it is told to invent nothing and to leave out a section whose field is absent.
- **Claim check.** Code (no model) reads the draft and flags every number, link and product name that is not in your approved answers. Numbers count in digits and in words (`three` matches `3`). Each flag shows the sentence and highlights the token. You fix the text, or press "Keep it" if the claim is true.
- **Export is held back.** The story Markdown is not offered until every flag is fixed or kept. The claim check runs again at export time, so an edit made after your last look cannot slip through. The checklist and the JSON are still available.

Two more rules are enforced by code and not left to the prompt. Em dashes are removed from the draft, and the Markdown export is refused if an answer changed after approval.

One limit: the check matches words, so it cannot catch a false sentence made of true words. Your review of the draft covers that. It also errs toward flagging, so a true claim may be flagged. That costs one click.

The checklist follows the same idea. The model reads the rules once and turns them into requirements, each with a quote from the rules that code verifies. After that, code sets every status. A requirement is Met only when evidence exists: a confirmed answer, or a fact about your repo such as a license file. A proposed answer you have not confirmed is not evidence. Rules that code cannot check stay Unknown. Unknown items that depend on an empty field become interview questions.

## Privacy

- Your session and your story draft are saved in your browser (`localStorage`). The server keeps no answers and has no database.
- The server routes only pass calls through to the AI model, to GitHub (public API, no token) and to devpost.com for rules links.
- Repo files, rules text and your answers go to the AI model, and nowhere else, to propose answers, read your replies, build the checklist and write the draft. This is also said on the first screen.
- Logs hold the route name and the error type, never answer text.
- "Start over" deletes the saved interview from your browser.

The model routes are limited per client IP and per session length. The defaults and settings are in [docs/model-providers.md](../../docs/model-providers.md).

## Run it locally

You need Node 20 or newer.

1. From the repo root, install everything:

   ```
   npm install
   ```

2. Create `apps/devpost-writer/.env.local` with your Anthropic key:

   ```
   ANTHROPIC_API_KEY=your-key-here
   ```

   `.env.local` is ignored by git. Amazon Bedrock works too, and the other settings (model, effort, rate limits) are in [docs/model-providers.md](../../docs/model-providers.md).

3. Start the app:

   ```
   npm run dev -w @totophetbot/devpost-writer
   ```

   Then open http://localhost:3000.

Without a key the app still opens and reads your repo. It tells you the AI model is not set up when a step needs it.

## Tests

```
npm run test -w @totophetbot/devpost-writer
npm run typecheck -w @totophetbot/devpost-writer
```

The tests need no network and no model key. GitHub answers come from recorded fixtures, and the model is a scripted fake provider. They cover:

- the schema, including the 200 character tagline limit
- the repo reader, with private repo, rate limit, missing license and truncation cases
- the rules reader and the checklist, with a fast-check property that Met always has evidence
- the claim check, including a draft with a made-up number, link and product name, and a fast-check property
- the Devpost export order and its refusal after a change
- the web layer: saving, the routes, the sources step, the story flow and the copy rules (no em dashes)
- the whole sample, from sources to export

## License

MIT
