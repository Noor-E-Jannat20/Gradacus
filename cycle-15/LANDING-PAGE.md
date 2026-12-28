# Cycle 15: landing page redesign

## What was asked
Make the landing page follow the supplied `Gradacus_Landing_Page.html`; the authentication panel should not be open all the time. Small buttons should make it pop up.

## What it is now
- **The page** is the supplied design, built from its own assets: the 1366×768 canvas with the pencil, rule, letter-by-letter Pirata One wordmark (the cream "A" crossing the pencil), Courier Prime tagline, books-and-pocket-watch drawing, signature and map texture.
  At 1366×768 it is pixel-identical to the supplied file everywhere except where buttons were added (0 of 984,548 pixels differ).
- **Small buttons.** *Log In* and *Sign Up* sit above the rule at the top right. *Continue without an account* sits under the tagline. *What Gradacus offers* is a quiet text button below it.
- **The authentication panel** is a dialog opened by *Log In* or *Sign Up* (it opens in the matching mode; the panel can still switch between them). It closes with the ✕, Escape, or a click outside; focus returns to the button that opened it.
  It is the same form as before with the same ids, so the sign-in logic in `app.js` is untouched: log in, sign up, forgot password, error messages, "continue without an account".
- **Signed-in visitors** who choose "Return to Welcome Page" see the same page with *Continue to Gradacus* and *Sign Out* in place of the sign-in buttons, and "Signed in as …".
- **A guest who chooses to sign in** from inside the app (the old flow) lands on the page with the panel already open.
- **The old feature section** (six features, three steps, disclaimer) was not in your design and is not on the page. Rather than delete the copy, it now lives behind *What Gradacus offers*. The brand statement "Measure your progress. Chart your course." (which an earlier cycle requires once on the landing screen) opens that dialog.

## Decisions I had to make (your file did not cover these)
| Question | Decision |
|---|---|
| Phones. The supplied page scales one landscape canvas, which is about a quarter size on a phone. | A second, portrait arrangement of the same pieces (pencil, title, tagline, books, signature) is used on tall screens. Phones scale by width and the page scrolls if the screen is short; tablets fit to the screen. |
| Button size. Scaled with the picture, buttons would shrink with it. | Buttons are anchored to points on the picture but drawn at real size (≥ 44 px tall at normal sizes). Caps stop them growing into the artwork when the picture is small. |
| The dialog's look. | Paper background, graphite border, Pirata One heading, Courier Prime text, maroon primary button, and a spine in the pencil's colours. Colours are only those of your file (plus two message colours); contrast is tested (all pairs ≥ 4.5:1). |
| Button wording. | Title Case, as everywhere in the app: *Log In*, *Sign Up*, *Sign Out*. |

## Files
**Added:** `landing.css`, `landing.js`, `landing/` (background.webp, books.webp, signature.png, fonts/pirata-one.woff2, fonts/courier-prime.woff2 — all extracted unchanged from your file), `src/landing-wiring.test.js`, `cycle-15/`.
**Changed:** `index.html` (the sign-in overlay markup; script/link tags), `styles.css` (97 old landing/sign-in rules and two stale selectors removed: −8.5% size, `!important` 718 → 598), `app.js` (one line: opens the panel for a guest who chose to sign in), `vite.config.js` (precache also includes `.webp`/`.png`), `src/brand-voice.test.js` unchanged.
**Not touched:** authentication logic, Firebase, Firestore rules, calculations, records.

## Editing it
- Copy and layout: `index.html` (inside `<div id="authOverlay">`). Positions are canvas pixels in `landing.css`; the portrait arrangement is under `.lp-stage.portrait`.
- Button positions: `.lp-nav` (top right) and `.lp-stack` (under the tagline; bottom centre in portrait).
- Scale rules: `landing.js` `fit()`.
- Fonts and images are plain files in `landing/`. If you replace an image, keep its pixel size or adjust the numbers in `landing.css`.

## Known limitations
1. **Landscape phones** (≈ 844×390): everything fits and works, but the picture is small, so the tagline is about 12 px and *Continue without an account* is about 25 px tall (capped so it never covers the books). Portrait phones and tablets are fine.
2. On screens wider or taller than the design the picture is centred with plain paper around it (as in your file); the map texture ends at the picture's edge.
3. Tested in headless Chromium only (emulation). Native `<dialog>` is supported by current Chrome, Edge, Firefox and Safari; Firefox and Safari rendering was **not** checked. No real device and no screen reader was used.
4. If the browser cannot run `<dialog>` (very old browsers), the Log In / Sign Up buttons do nothing; *Continue without an account* still works.
5. The sign-in dialog shows the app's existing message when the sign-in service cannot be reached; it is only visible once the panel is opened.
