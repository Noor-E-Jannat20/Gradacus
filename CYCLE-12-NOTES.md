# Cycle 12: Guided Academic Assistance

Two scenario tools, one prerequisite explorer and a short, specific "Worth looking at" list, all **hypothetical, in memory and never saved**.

- **Scenario Explorer** (CGPA page, replaces the earlier single-grade panel, which briefly wrote the hypothetical grade into the live record): combine different grades, different credits, a repeat and a proposed semester, with a full explanation of records used, assumptions, rule and arithmetic, and what is missing.
- **Plan Scenarios** (Degree Roadmap page): leave a course out, postpone one, add one, and compare with the saved roadmap (credits, where the plan ends, changed semesters, problems newly flagged or resolved), using the roadmap's own placement check.
- **Prerequisite explorer**: the whole chain, an order, and the earliest semester as a stated lower bound.
- **Guidance**: items shown only when a record points to something, each with its evidence and a button that opens the right tool. Nothing applies a change. There is no "apply to my roadmap" button, by design.

No new CGPA arithmetic (the app's `tallyCourses` is reused), no new academic rule, no new saved data, no AI or external service, no new navigation tab.

**Tests:** 682 unit tests pass (550 + 132 new); 56 browser checks pass on source and on the production build; Cycle 11 (47) and Cycle 9 (77) browser suites still pass. Browser tests are headless-Chromium emulation. **No physical device was tested.**

Read: `cycle-12/AUDIT.md`, `CALCULATION-RULES.md`, `POLICIES.md`, `KNOWN-LIMITATIONS.md`, `TEST-REPORT.md`, `MODIFIED-FILES.md`, `screenshots/INDEX.md`.
