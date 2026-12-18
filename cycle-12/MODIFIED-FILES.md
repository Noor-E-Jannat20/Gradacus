# Modified files — Cycle 12

- `index.html` — replaces the previous single-purpose grade scenario card with the multi-course scenario explorer, retains a recorded-course grade preview, and adds the roadmap planning sandbox.
- `app.js` — adds non-persistent scenario interaction, keeps single-course grade preview non-mutating, and adds temporary PlanCore move previews.
- `scenario-core.js` — new deterministic calculation/validation helper.
- `src/scenario-core.test.js` — new unit tests for weighted calculation, invalid inputs, duplicate rows, empty baseline and credit-load comparison.
- `styles.css` — responsive styling for the new controls and results.
- `cycle-12/*` — audit, implementation notes, test/build reports, limitations and screenshot availability note.
- `CYCLE-12-NOTES.md` — cycle summary.

No Firebase, authentication, saved-state schema, Course History records, or existing roadmap data files were changed.
