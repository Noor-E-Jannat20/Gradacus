# Known limitations (Cycle 11)

1. **The history depends on the roadmap.** Course History has no semester or date, so "which semester" means "which roadmap semester lists this course". If the roadmap does not match when courses were actually taken, the history will not either. Courses the roadmap does not list are shown, but cannot be placed in time.
2. **A retake sits with the semester that lists its course code**, not with the semester in which it was retaken (that is not recorded). The retake is therefore shown among the earlier semester's counted courses and the replaced attempt as not counted.
3. **"CGPA after Semester N" is a reconstruction, not a saved snapshot.** There is no stored earlier CGPA. Corrected grades or moved courses rewrite every later row.
4. **No edit history.** If a grade is changed, the old grade is not kept, so the only recorded change is a retake. A real "changes over time" log would need new saved data and belongs to a future cycle.
5. **Semester numbers are not calendar terms.** Gaps (Semesters 1, 2, 4) are treated as consecutive for "the previous recorded semester". There are no years or term names.
6. **Credits come from two sources.** Roadmap credits use curriculum data; recorded credits are what the student entered. They can differ (and custom courses may have no roadmap credit), and the page labels each.
7. **Rounding on exact halves** follows the CGPA tab (see DATA-INTERPRETATION), so a figure such as 3.075 can print as 3.07.
8. **Compare selections are not remembered**; they reset when the page reloads. Nothing about Insights is saved.
9. **Many semesters.** Beyond about 8 recorded semesters the chart scrolls sideways, and the tables get long. Tested with 4 recorded semesters in the browser and many more in unit tests only.
10. **One grade scale** (the app's existing 13 letters). Unrecognised grades are left out and reported, as in the CGPA tab.
11. **Overlap with the dashboard.** The dashboard keeps its existing "up from your previous CGPA" line, which appears only for an increase. Insights states the same comparison in both directions. It was not changed in this cycle.
12. **Testing limits.** Headless Chromium only. No physical phone or tablet, no Firefox or Safari, no screen reader, no print preview. Accessibility was checked by structure (names, captions, headings, focus, contrast calculation) and not by assistive-technology testing. The Cycle 10 planner browser scripts were not part of the archive and could not be re-run (their unit tests and the Cycle 9 browser suite were).
13. **Account mode.** Insights reads the same in-memory records for guests and accounts and writes nothing. It was exercised in the browser in guest mode; account mode was covered only by the Cycle 9 suite (sign-in, save, conflicts, deletion) running with the new code and no page errors, not by Insights-specific checks.
