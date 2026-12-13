# Cycle 6 — Visual Identity Consolidation

Goal: one coherent product, same vintage parchment look.

## What changed
- **One token source.** `styles.css` now opens with a single authoritative `:root` block: brand brown (`--sb`, `--sb-2`, `--sb-hi`), surfaces (`--parch`, `--parch-2`, `--card`, `--card-2`), text/lines (`--ink`, `--muted`, `--rule`, `--tan`), on-brown text (`--on-sb`, `--on-sb-dim`), status (`--hi --med --lo --ok`), course/chart palette (`--c1…--c8`), fonts (`--serif --type --sans --display`), shape/depth (`--r-sm/md/lg/pill`, `--shadow-sm/md/lg`, `--focus-ring`, `--scrim`) and spacing/layout (`--s1…--s5`, `--pad`, `--gap`, `--gutter`, `--wrap-max`). All other `:root` colour blocks were deleted.
- **Legacy variables removed** (cosmic, Swiss and alias names: `--void --midnight --indigo --lilac --ash --fog --steel --accent --iris --cosmic --glow* --rim --bg-0/1 --panel* --line --text --text-dim --cyan --magenta --violet --green --amber --red --font-head/body --paper* --signal --butter`). Every use in CSS, `app.js` and `index.html` was remapped to a token.
- **Cosmic styling removed:** starfield, Grainient background (markup, CSS, `grainient.js`), dark violet modal scrims (now `--scrim`), violet rgba tints/shadows (now brown).
- **Swiss red/yellow removed:** red top rule on the dashboard greeting, red hover/focus rules, yellow `--paper-alt` card hover, grey Swiss surfaces. PWA manifest `theme_color`/`background_color` are now `#6b4430` / `#efe3d2`.
- **Purple nav colours:** the RubberSegment options in `app.js` read `--sb-2 / --parch-2 / --on-sb / --ink` via `cssToken()`; its CSS defaults use tokens too.
- **JS palettes:** grade pill colours, deadline charts (line, streak flame, status bar) use tokens. New courses get an earth-tone palette. Courses saved earlier with the old violet colours are mapped to the matching earth tone at render time (`cColor`); stored data is not rewritten.
- **Dead CSS pruned:** 591 rules (1810 → ~1220) proven to have no effect or no matching element, by deleting each rule in a live browser and comparing computed styles across 33 app states.
- **Standardised surfaces** (final "COMPONENT STANDARD" block): cards/panels/stat tiles use `--r-sm`, 1px `--rule`, `--shadow-sm`; buttons/icon buttons/toast `--r-sm`; modal surfaces (deadline modal, onboarding card, auth card) `--r-md`, `--shadow-lg`; one focus ring for inputs.

## Verification
- 221/221 unit tests pass; `npm run build` succeeds.
- 33 states (desktop, tablet 820, phone 390) captured before and after; computed-style comparison shows only intended differences (off-palette greys → parchment tokens, red rule removed, radius/shadow standardised, nav/text colours unified).

## Not verified / limitations
- Google Fonts, GSAP and Firebase are blocked in the test sandbox, so fonts fell back to system fonts and animations/live sign-in were not seen. Check the real fonts and the nav slide animation in a browser.
- Hover/focus/active states cannot be captured automatically; they were converted by token mapping and should be spot-checked.
- Roughly 300 `!important` remain (layered overrides); removing them was left out to avoid regressions. Some one-off literal colours remain in decorative rules (e.g. ring track, tints).
- Contrast of the slightly darker `--muted` is unchanged from Cycle 4.
