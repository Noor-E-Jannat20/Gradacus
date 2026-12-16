# Cycle 8 — Outstanding issues

1. **Not tested on real devices, Safari or Firefox.** All checks ran in headless Chromium. Web fonts were blocked in the sandbox, so serif headings rendered in a fallback font in screenshots.
2. **CSS cascade debt.** `styles.css` has about 310 `!important` declarations and earlier layers define `.btn` several times with conflicting values. Cycle 8 added one layer on top rather than rewrite them. A consolidation cycle would be safer than more overrides.
3. **Dead code.** `rubber-segment.js` loads on every visit but never mounts, because `#navSegment` is not in the HTML. `renderViz()` is still unreachable (noted in Cycle 7). Neither was removed in a refinement cycle.
4. **Heading levels.** Panel titles are `h2` beneath the page `h2`. Changing them to `h3` needs the CSS selectors changed too.
5. **Two confirm patterns remain.** Native `confirm()` for degree switch and unsaved changes; the two-tap "Confirm?" button for deletes. Behaviour was left unchanged.
6. **Tooltips are native `title` only**, so they do not appear on touch devices.
7. **Button heights** still differ (30 / 36 px) on desktop. Normalising would shift layouts.
8. **Deadline Tracker's "Completed" panel** (Cycle 7) remains unreachable, so it was not refined.
9. **Phone: Settings** is reachable from the Deadline Tracker and the account menu only, because the sidebar footer is hidden at that width.
