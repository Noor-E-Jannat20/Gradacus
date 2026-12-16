# Cycle 10 — Academic planning audit (Cycle 9 baseline)

Baseline: 390 tests and the build passing. Audited `app.js` (Degree Roadmap section), `src/data/curriculum.json`, `integrity-core.js`, `dashboard-core.js` and the CGPA calculations.

## Already existed (reused, not rebuilt)
| Capability | Where |
|---|---|
| Semester blocks, up to 5 courses each, add / insert / renumber / delete (with confirmation) | `app.js` roadmap |
| Course picker with search, filters, "completed" badge, custom courses | `rmOpenPicker` |
| Curriculum data: 61 courses with name, credits, lab / project flags, prerequisites; foundation, core and elective lists for CSE and CS; program totals (136 / 124) | `src/data/curriculum.json` |
| Prerequisite confirmation dialog | `rmOpenPrereqConfirm` |
| Earned credits and CGPA | `computeStats` (not touched) |
| Persistence, integrity checks, no schema for planning beyond `state.planner` | `persistence-core.js`, `integrity-core.js` |

## Gaps found
| # | Finding | Effect |
|---|---|---|
| 1 | Prerequisites were advisory only. A course could be planned before, or beside, its own prerequisite | No prevention of obvious violations |
| 2 | The summary added every planned course together, including courses already completed and courses in earlier semesters, then subtracted that from the requirement | "Remaining" and "Planned" could double count and could not be told apart from "projected" |
| 3 | "Completed" was decided three separate ways (earned credits, the picker, the prerequisite check) | Risk of disagreeing numbers |
| 4 | No way to move a course between semesters; only remove and re-add | Hard to revise a plan |
| 5 | No view of compulsory requirements, elective credit, or what to plan next | The four "where am I" questions were unanswered |
| 6 | No workload comparison; no comparison of a plan with the records | Heavy semesters invisible |
| 7 | Even when every prerequisite was already completed, the app asked the student to confirm them | Needless friction; the app could verify them itself |
| 8 | The CGPA page and the roadmap each have their own degree selector, and nothing warns if they disagree | Credit figures can silently differ |
| 9 | Past semesters were not distinguished from the plan in any way that explained they are history | Unclear what editing one means |

Finding 8 is surfaced as a notice, not changed (two selectors remain; see Outstanding issues in IMPLEMENTATION.md).
