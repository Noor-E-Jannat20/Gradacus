# Cycle 10 — Implementation

## Design in one paragraph
All planning arithmetic lives in one pure module, `plan-core.js`, that reads the student's records and plan and returns a model; it cannot write to either. `plan-view.js` turns the model into HTML strings. `app.js` builds the input, renders, and wires events. There is **no schema change and no new persisted field**: everything is derived, so existing data cannot be altered by an upgrade.

## Credit vocabulary (kept separate)
| Term | Meaning |
|---|---|
| Completed | Earned credits: the CGPA's existing figure (Course History plus previously completed credits). Unchanged |
| In progress | Courses in the current semester that are not completed |
| Planned | Courses in a future semester that are not completed |
| Not yet planned | Remaining credits that nothing in the plan covers |
| Projected | Completed + in progress + planned |

Rules: a planned course is never completed; a completed course is never planned (it is flagged); courses in earlier semesters are history, not plan; a course placed twice counts once; remaining = required − completed, never negative. The four figures add up to the requirement (tested).

## What students can now do
- See **Where You Stand**: a four-part credit bar (solid, striped, light, outlined, so it does not rely on colour), a projection in semester numbers, and the four questions (completed, studying now, what remains, what to plan next).
- Open **Requirements in detail**: every foundation and core course as completed / in progress / planned / not recorded or planned, the elective-credit figure (labelled derived), and hidden prerequisites.
- Plan with **prerequisite protection**: adding or moving a course is refused when a prerequisite is planned in the same or a later semester, or when a course that needs it is planned in the same or an earlier semester. The message names the courses and the fix. An unrecorded prerequisite warns and asks for confirmation. If every prerequisite is already completed or planned earlier, no confirmation is asked.
- **Move** a planned course to another current or future semester (select on each row). Past semesters offer no Move.
- Read each row: completed badge, each prerequisite with its state, "No prerequisites listed" or "Prerequisites not entered".
- Use **Plan check**: errors, checks and notes, each linking to its semester. A new student's empty blocks produce no warnings.
- See **workload**: credits per semester, flagged only when above an even pace by more than one course.
- Revise freely: plan edits touch only `state.planner`. Earlier semesters stay and say they are history.

## Preserving records
- `plan-core.js` never mutates its input (tested). `placeCourse` returns a new list; `app.js` applies it only to `state.planner.semesters`.
- A guard test fails if the planner section of `app.js` assigns to `state.courses` or prior credits.
- A browser test serialises Course History and previous credits before and after add, move, remove and delete-semester, and requires identical output.

## Files
| File | Change |
|---|---|
| `plan-core.js` (new, 388 lines) | Pure logic: credits, prerequisites, validation, placement, requirements, suggestions, workload, projection |
| `plan-view.js` (new, 203 lines) | HTML builders and wording |
| `app.js` | Planning context and model; overview; track nodes and flags; detail rows and notices; blocking in add flow; Move; verified-prerequisite shortcut; planner re-renders on opening the page. About 148 changed lines |
| `index.html` | Overview section, two script tags, old three-tile summary removed |
| `styles.css` | Appended "Cycle 10" block (existing tokens only) |
| `src/plan-core.test.js`, `src/plan-view.test.js` (new) | 74 tests |
| `cycle-10/` | These reports, screenshots, test output |
Unchanged: onboarding, Progress recognition, contextual messages, dialog focus restoration, all academic and CGPA calculations, persistence and integrity code, the curriculum data.

## Tests
464 pass (390 existing + 74 new). Production build passes. Browser scenarios (`browser-scenario-planning.txt`, 44 checks at 1366 and 390 px) and the Cycle 8 navigation regression (`browser-regression-navigation.txt`, 48 checks) pass.
Two of my own first-draft checks were too weak (one passed on any boolean; one passed because a dialog was open). They were found and rewritten to assert the exact outcome.

## Outstanding issues
1. Two degree selectors (CGPA page and roadmap) remain; a notice appears when they disagree. Merging them touches persisted state and was out of scope.
2. The 12-semester pace is an existing assumption, not data; it only drives the "heavier than an even pace" flag.
3. Same-semester prerequisites are refused because the data has no co-requisites. If the university allows them, a course may be wrongly refused; the message says exactly why, and the student can plan the prerequisite earlier.
4. The roadmap description text still says "BRAC University's CSE department" for both programs (pre-existing).
5. Elective rules (how many from which group) are unknown; only the derived total is shown.
6. Tested in headless Chromium only; no real devices, Safari or Firefox. Web fonts were blocked in the sandbox, so headings show a fallback serif in screenshots.
7. Dead code from earlier cycles (`rubber-segment.js`, `renderViz`) was left alone.
