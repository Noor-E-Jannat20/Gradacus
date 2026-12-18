# Cycle 11: Academic Insights & Historical Analysis

**Academic Insights** is a collapsible section on the CGPA page (above Course History). It shows observations, a semester-by-semester history, a CGPA-over-time chart, credits by semester, a two-period comparison, grade distribution by semester, course grades and recorded changes (retakes).

- Reuses the existing CGPA arithmetic (`tallyCourses`, extracted from `computeStats`; results proven identical on 5,000 random record sets) and the roadmap's own placement rule. No new academic rule, no new saved data, no new navigation tab.
- Course History has no dates, so semesters come from the Degree Roadmap and "CGPA after a semester" is rebuilt from current records. Both are stated on screen. No edit history exists, so only retakes are shown as changes.
- Personal only: no rankings or comparisons with others. No predictions, causes or judgements; wording is enforced by tests.
- **550 unit tests pass** (464 existing + 86 new). **47 browser checks** pass on source and on the production build; the Cycle 9 browser suite (77) still passes. Browser testing was headless-Chromium emulation; **no physical device was tested**.

Read: `cycle-11/AUDIT.md`, `DATA-INTERPRETATION.md`, `KNOWN-LIMITATIONS.md`, `TEST-REPORT.md`, `MODIFIED-FILES.md`, `screenshots/INDEX.md`.
