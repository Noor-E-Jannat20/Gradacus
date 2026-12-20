# Known limitations (Cycle 12)

1. **Policies are the app's, not verified against a university.** See POLICIES.md. In particular the repeat rule (the repeat replaces the earlier grade, even if lower) is the one the app has always used; it has not been checked against any official regulation.
2. **Scenarios are not saved.** They live in memory, survive moving between tabs, and disappear on reload, sign-out or a replaced record set. One grade scenario and one plan scenario at a time; no side-by-side comparison of scenarios.
3. **No "apply" button, by design.** To make a change for real, the student uses Course History or the Degree Roadmap. This is a decision for the student to revisit, not an oversight.
4. **Steps are order-dependent.** A later step is applied to the result of the earlier ones. Only one step per kind and course is kept in grade scenarios (a new one replaces the old).
5. **Earliest semester is a lower bound.** It ignores offering schedules, seat limits and co-requisites, and the semester cap, because none is in the data.
6. **Plan results use the roadmap's own limits and warnings**, including a pace figure (about 11.3 credits per semester) that is not from the curriculum data, so a "heavy semester" note compares credits only.
7. **"Current semester" may be an estimate.** Guidance about this semester's ungraded courses uses the roadmap's idea of the current semester, which the roadmap estimates from credits when the student has not set it (existing behaviour).
8. **Guidance is limited to what the records can show.** Four items per page at most; it cannot know about courses never entered in Course History or the roadmap.
9. **Unused styles remain.** The old `.whatif-panel` and related rules in `styles.css` are no longer used. They were left because removing them is outside the cycle's scope and carries no benefit beyond tidiness.
10. **No reverse calculation** (what semester GPA would reach a target CGPA), no multi-semester CGPA projection, no what-if for degree completion dates. Not requested; future cycle if wanted.
11. **Testing limits.** Headless Chromium only. No physical phone or tablet, no Firefox or Safari, no screen reader, no print preview. Accessibility was checked by structure and the browser tests (labels, captions, 44 px controls, keyboard focus), not by assistive-technology testing. Account mode was exercised only by the Cycle 9 regression suite (no scenario-specific checks while signed in), though scenarios read the same in-memory records for guests and accounts and write nothing.
12. **Cycle 10 browser scripts** were not in the archive and could not be re-run (their unit tests are part of the 682).
