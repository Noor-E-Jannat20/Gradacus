# Cycle 13 implementation notes
- `preferences-core.js`: section definitions, `sanitizeDashboard`, `resolveDashboard`, `moveSection`, `setSectionVisible`, `applyArrangement`, `resetDashboard`, `arrangementOf`, `layoutRows`. All pure. `resolve()` still returns scalar preferences only.
- `preferences.js`: `applyDashboard()` reorders the real elements inside `#dbSections`, sets `hidden` and `data-span`, updates the "Customise" link; Settings clusters, the layout group, preview, live-region announcements, focus restore; `handleClick` for move / restore / change name.
- `index.html`: dashboard sections wrapped in one `#dbSections` container, each with `data-dsec`. Contents unchanged. The two old paired wrappers were removed; the container's grid replaces them.
- `styles.css`: appended Cycle 13 block (grid, preview, controls). No colours, fonts or sizes are user-selectable.
- `app.js`: one line routes Settings button clicks to the preference module. `dashboard.js`: opens Settings from "Customise this page".
- Unchanged: authentication, Firebase, calculations, records, Firestore rules, brand identity.
