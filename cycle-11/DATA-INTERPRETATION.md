# How Academic Insights reads your records

Everything on the Academic Insights section (CGPA page, above Course History) is worked out from two things the student entered: **Course History** and the **Degree Roadmap**. Nothing is estimated, guessed or compared with anyone else.

## The rules, in order

1. **Which courses count.** The CGPA's own rule: switched on, a recognised grade, usable credits; an attempt replaced by a retake does not count. Earned credits are those with a grade above F. The history calls the same function the CGPA uses (`tallyCourses`), so a semester cannot be worked out by a different rule.
2. **Which semester a course belongs to.** Course History has no dates, so the only link is the roadmap: a course belongs to the lowest-numbered roadmap semester that lists its code (case and spaces ignored). A course listed again in a later semester is not counted there again. A graded course no semester lists goes on its own row, **"Not in a roadmap semester"**. It still counts in the CGPA.
3. **What is history and what is a plan.** A semester is *recorded* if every course it lists has a counted grade, *partial* if some do, and *planned* if none do. Only recorded and partial semesters appear in the history and the charts. Planned semesters are listed separately, labelled **"Planned, not a record"**, with only the roadmap's credit figure. No planned semester ever feeds a calculation or a sentence about results.
4. **CGPA after a semester.** The previous record (if usable) first, then each recorded semester in number order. It is **rebuilt from today's grades and placements**; it is not a saved snapshot. If a grade is corrected or a course moved, every later row changes with it.
5. **Semester GPA.** Quality points over credits for that semester's graded courses only. Unfinished semesters use their graded courses and say so.
6. **Reconciliation.** The previous record, every semester and the "not placed" row are added back together and checked against the CGPA tab. If they ever differ by more than rounding, a note appears. They have matched in every test.
7. **Rounding.** Figures are shown with `toFixed(2)`, exactly as the CGPA tab shows the CGPA, and comparisons use the figures as shown, so a difference smaller than 0.01 is reported as "the same". Because of binary arithmetic, a value that is exactly halfway by hand (3.075) can print as 3.07, the same as the CGPA tab would.

## When a sentence is written, and when it is not

| Observation | Appears only when |
|---|---|
| CGPA after the latest recorded semester vs the one before | two recorded semesters |
| Semester GPA comparison | each has at least 2 graded courses |
| Credits earned comparison | **both** semesters are fully graded (otherwise a note says it was not compared) |
| Grades "vary across courses" (lowest and highest, with course codes) | latest recorded semester has at least 3 graded courses and more than one distinct grade |
| Change across several semesters | at least 3 recorded semesters |
| Previous CGPA vs today | a usable previous record and at least one counted course; carries the caveat that the entered figure is unchecked |
| Roadmap credits vs recorded credits | the roadmap has credit data for every course in that semester |
| Retakes | at least one recorded retake |
| Notes (not placed, partial semester, unusable values, mismatch) | whenever that situation exists |

With one recorded semester the page says what is needed instead of drawing a trend. With none, it says so and points to Course History and the roadmap.

## Wording rules (enforced by tests)
A sentence reports numbers and direction (`higher than`, `lower than`, `the same as`, `by 0.06`). It never states or hints at a cause, never judges (`good`, `poor`, `struggling`, `improved`, `failed`), never advises, never forecasts (`will`, `likely`, `on track`), and never mentions other students or rankings. A fall is worded exactly as a rise is.

## Traceability
Each observation shows **Period**, **Based on N courses**, **From:** (which records), and an italic **caveat** where something is left out. Every figure sits in a table beside the chart, and each semester's courses and grades can be opened under "Course grades". The page rebuilds whenever a grade, credit, previous record or roadmap placement changes.
