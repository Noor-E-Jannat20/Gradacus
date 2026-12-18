# Cycle 11 audit (done before any code was changed)

Starting point: `Gradacus-v14-cycle10.zip`. Baseline: `npm ci`, **464 unit tests passed**, production build succeeded.

## What already existed

| Area | What is there | Decision |
|---|---|---|
| CGPA | `computeStats()` in `app.js`: previous record, then every course that is switched on, graded, with usable credits (`Integrity.courseStatus`), a retake replacing the attempt before it; earned credits = any grade above F. Displayed with `toFixed(2)`. | **Reused, not rewritten.** Its loop was moved into `tallyCourses()` so the history calls the same code. Proven identical (see TEST-REPORT) |
| Course History row | `{id, code, credits, grade, included, replaced, repeatOf}`. **No semester, no term, no date.** | Drives the main design constraint (DATA-INTERPRETATION) |
| Semesters | Degree Roadmap `planner.semesters[{number, label, codes}]`; `plan-core.js` already treats the first semester listing a course as its home and matches courses to records by code | **Reused the same placement rule** (first listing wins, matched by `PlanCore.keyOf`) |
| CGPA over time | **Not stored.** No snapshot of an earlier CGPA exists anywhere | Rebuilt from current records; stated on screen |
| Edit history | **None.** A corrected grade overwrites the old one | Not invented. Only retakes are recorded changes |
| Visualisations | Dashboard "Grade Overview": a bar per grade with the letter and the count printed (single colour, readable without colour). Dashboard CGPA figure with the existing "up from your previous CGPA" line | **Left unchanged.** No chart needed fixing, so none was "improved" |
| Previous record | `priorCgpa` / `priorCredits`, validated since Cycle 9 (`Integrity.effectivePrior`) | Reused as the first point of the history |
| Navigation | Exactly five tabs, fixed by an existing test and by the mobile bar sizing | **No sixth tab.** The section lives on the CGPA page |
| Persistence | Whole state saved by Cycle 9's pipeline | **No new saved data.** Insights only reads, so no schema or Firestore change |

## What was genuinely missing (and so built)
1. A semester-by-semester history with cumulative CGPA, credits and grade counts.
2. A chart of CGPA over time, and a credits-per-semester view.
3. Comparison of two of the student's own periods.
4. Plain-language observations, each with period, basis and caveat.
5. Empty and thin-data states for all of the above.

## What was deliberately not built (scope)
Edit history/audit log, term dates, projections or "what you need to reach X" (the CGPA tab's existing scenario tool is the only projection and stays separate), sharing/export of insights, goals, any comparison with other students.
