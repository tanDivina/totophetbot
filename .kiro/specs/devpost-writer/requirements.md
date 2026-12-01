# Requirements: devpost-writer

## Introduction
A web app built on `skeleton/` that helps a hackathon builder write their Devpost submission. It first reads two sources the person gives it: their public GitHub repo and the hackathon's rules. It fills what it can from those sources, then interviews the person only about what is still missing. The result is a Devpost story the person approves, plus a rules checklist that shows which requirements are met, missing or unknown.

This app is the first of two Skeleton Crew apps. It must use the skeleton as a library and add only a schema, source readers, prompts and a skin. If it needs engine changes, those go into `skeleton/` with their own tests.

## Requirements

### 1. Sources
**User story:** As a builder, I paste my repo URL and the rules, so that the bot does not ask me things it can look up.
1. The person SHALL be able to give a public GitHub repo URL and the hackathon rules (pasted text, or a public Devpost URL).
2. The repo reader SHALL read the README, the license file, the top-level file list, `package.json` (or equivalent manifest) and the `.kiro/` folder (specs, steering, hooks) through the public GitHub API, with no token required.
3. WHEN a value is filled from a source THEN it SHALL be stored as `proposed` with the source (file path or rules section) as its provenance, and the person SHALL confirm it before it counts.
4. IF a source cannot be read (private repo, rate limit, bad URL) THEN the app SHALL say so in plain words and continue as a normal interview.
5. The reader SHALL never send the repo contents anywhere except the configured ModelProvider.

### 2. Schema
**User story:** As a builder, I get asked for everything a strong Devpost entry needs and nothing else.
1. `apps/devpost-writer/schema.json` SHALL cover: project name, tagline, inspiration, what it does, how it was built, challenges, accomplishments, what was learned, what's next, built-with list, demo URL, video URL, repo URL, license, category, and a `toolUsage` section (for Kiroween: specs, hooks, steering, MCP, property-based tests, powers, custom agents, each with a short description of how it was used).
2. Tagline SHALL be limited to the Devpost length limit (200 characters) and validated by the schema.
3. URLs SHALL be validated as URLs; the repo URL SHALL match the repo the sources were read from.

### 3. Rules checklist
**User story:** As a builder, I see before I submit which rules I meet, so that I am not disqualified for a missing license or video.
1. The rules reader SHALL turn the rules into a list of checkable requirements (for example: public repo, OSI license, `.kiro` folder committed, video under 3 minutes, working app URL, started after the start date).
2. Each requirement SHALL have a status of `met`, `missing` or `unknown`, and `met` SHALL point to evidence (a stored field value or a repo file).
3. The checklist SHALL be built by code from stored values and source facts, not written freely by the model.
4. Unknown items SHALL become interview questions.

### 4. Story draft
**User story:** As a builder, I get a well-written story that only says true things about my project.
1. The story draft SHALL be written only after the person approves the record (skeleton approval step).
2. The model SHALL write the draft from the approved record only. Every number, name, tool and claim in the draft SHALL come from a confirmed field.
3. A check SHALL flag any number, URL or product name in the draft that does not appear in the approved record; flagged sentences SHALL be shown to the person before export.
4. The draft SHALL follow the steering copy rules: no em dashes, plain words.
5. The person SHALL be able to edit the draft before export.

### 5. Export
1. Export SHALL produce Markdown laid out in Devpost's section order, ready to paste, plus the rules checklist as Markdown, plus the approved record as JSON.
2. Export SHALL refuse if the record changed after approval (skeleton content hash).

### 6. Web app
1. Next.js App Router app in `apps/devpost-writer/`, deployed on Vercel.
2. Three screens: sources (repo URL + rules), interview (chat), review (summary, checklist, draft, export).
3. The session SHALL be stored in the browser (localStorage) and the server SHALL not persist answers. Server routes only proxy model and GitHub calls.
4. A sample session (`apps/devpost-writer/samples/`) SHALL run the whole flow with the fake provider for tests and the demo video, using this repo (totophetbot) as the example project.
