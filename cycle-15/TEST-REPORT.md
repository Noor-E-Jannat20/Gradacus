# Cycle 15 test report (all executed; headless Chromium = emulation, no physical device)
| Check | Result | Log |
|---|---|---|
| Unit tests (Vitest) | **820 / 820** (784 inherited + 36 new in `src/landing-wiring.test.js`) | `regression/unit-tests.txt` |
| Landing page browser suite, source | **59 / 59** | `regression/landing-browser-source.txt` |
| Landing page browser suite, **production build (`dist/`)** | **59 / 59** | `regression/landing-browser-dist.txt` |
| Cycle 9 account/sync suite (updated copy) | **77 / 77** | `regression/cycle9-browser-updated-copy.txt` |
| Cycle 13 customisation suite (updated copy) | **98 / 98** | `regression/cycle13-browser-updated-copy.txt` |
| Guest-to-account import suite (updated copy) | **47 / 47** | `regression/migration-browser-updated-copy.txt` |
| Cycle 12 (updated copy from Cycle 14) | **56 / 56** | `regression/cycle12-browser-updated-copy.txt` |
| Cycle 11 (patched copy, as in Cycle 14) | **47 / 47** | `regression/cycle11-browser-patched-copy.txt` |
| Style and pixel comparison of the rest of the app, Cycle 14 build vs this build: 20 screens (10 states × desktop/phone) | **0 style changes, 0 removed elements, pixel-identical** (the one added element per screen is the new `landing.js` tag) | `css-regression-log.txt` |
| Pixel comparison with the supplied landing page at 1366×768, excluding the added buttons | **0 of 984,548 pixels differ** | measured, see LANDING-PAGE.md |
| Layout at 15 viewport sizes (320×568 … 1920×1080, landscape and portrait) | no overflow, nothing clipped, no overlap, every action reachable | `regression/landing-browser-source.txt` (checks L1 and L2) |
| Production build | succeeded; 5 new assets hashed and precached (35 entries, 813 KiB) | `regression/build.txt` |
| Firestore emulator tests, real-Firebase staging, real devices, Firefox/Safari, screen readers | **NOT RUN** (unchanged from Cycle 14; see `cycle-14/OUTSTANDING-LIMITATIONS.md`) | |

## "Updated copies"
The earlier suites assumed an always-open sign-in panel. Copies in `cycle-15/browser-tests/regression-*` differ **only** by pressing *Log In* / *Sign Up* first (header comment in each). The originals in earlier cycle folders are untouched and would now fail at those steps. The Cycle 9 copy also proves the new hook: its guest→account tests call `leaveGuestForAuth('signup')` and then type into the form, which only works if the panel opens by itself.

## Problems found while testing, and fixed
1. The wordmark rendered in a fallback serif: a global `h1 { font-family … !important }` in `styles.css` overrode it. Fixed with scoped overrides; now asserted (P3, P4).
2. Dialog inputs and labels picked up the app's global Inter font, borders and bold labels. Fixed and checked visually.
3. Tagline clipped on phones; buttons touched the pencil on phones; guest button reached 12 px into the books at 1024 px wide; on 320×568 the action stack was clipped off the bottom. All fixed and now guarded by the layout check over 15 sizes.
4. Two brand-voice tests failed (earlier decisions: the brand statement appears once on the landing screen; account buttons are Title Case). The page was adapted to them, not the tests.
5. The style-comparison tool reported differences that were caused by the *mouse pointer* resting on different content in the two builds (:hover). The tool now parks the pointer before capture.
6. Two of my own browser checks were wrong (a focus-trap check that did not allow for the browser's own toolbar; a wrong page selector). I corrected them to assert exactly what they claim.
