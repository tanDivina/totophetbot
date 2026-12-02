# Finca report samples: design notes

Everything here is made up. The farm, the plots, the workers and the dates are fictional, and no
real farm, person or place is named. The farm is a small mixed cacao and banana farm in an
unnamed humid lowland region.

## The farm

- Plots: "lote del arroyo" (river plot), "lote de la loma" (hill plot), "low plot".
- Workers (first names only, all invented): Teodoro, Rosalba, Ismael.
- Crops: cacao and banana. The farm sells its 100% cacao paste at the Saturday market.

## The two samples

Each `*.sample.json` is a finished interview in plain data: the turns (the fields asked and the
reply), one answer per field with the turn and the exact quote it came from, the fields the
person skipped, and the item counts of the arrays.

| File | Language | Report date | What it shows |
|---|---|---|---|
| `dia-de-cosecha.sample.json` | Spanish | 2026-11-18 | Two plots, two crops on the first, one disease, three workers, one input, one problem, two next actions. Four fields skipped. |
| `rainy-day.sample.json` | English | 2026-11-19 | Spoken the day after, so "yesterday" is stored as a full date. Heavy rain, no harvest, no pests, no inputs. Thirteen fields skipped. |

Both reports are for a day in the past, and neither report date is later than `interviewDate`.

## How they are used

`build-session.ts` replays a sample into a session with the skeleton's own transitions
(`addItem`, `beginTurn`, `recordReply`, `change`, `skip`, `checkRecord`). It stops at step
"approval". It adds no hash: the skeleton computes the approval hash when a test calls
`approveSession`, so a sample can never carry a hand-written approval.

`test/samples.test.ts` checks each sample against `schema.json`, checks that every quote is in
the reply of its turn, approves the session and exports the three files.
