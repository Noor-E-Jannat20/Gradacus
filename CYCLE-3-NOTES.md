# Brand voice and emotional experience (Cycle 3)

Copy and communication only. No redesign, no schema change, no change to any calculation. Builds on Cycle 1 (profile/onboarding) and Cycle 2 (personal dashboard).

## Where things live
| File | Role |
|---|---|
| `brand-voice.js` (new) | Pure copy/logic, `window.GradacusVoice`: the two brand statements, section intros, shared empty states, sign-in messages, save messages, notification wording, `cgpaImprovement()`. Loads first. Tested in `src/brand-voice.test.js`. |
| `dashboard-core.js` | Dashboard intro now comes from the module; greeting/message wording refined (below). |
| `index.html`, `app.js`, `onboarding.js` | Copy applied; terminology standardised. |
| `styles.css` | Last block only (see "One CSS fix"). |

## Brand statements (used once each)
- "Measure your progress. Chart your course." - landing hero only.
- "Your journey. Your pace. Your Gradacus." - first welcome screen only (a test enforces both).

## Section intros (match the brief; a test checks index.html)
Dashboard / CGPA Calculator / Degree Roadmap / Deadline Tracker / Reference Desk pages now carry the briefed heading + description. Navigation names are unchanged ("Reference Desk" kept, not "Academic Reference Desk", to stay consistent with the nav and landing). Dashboard: the personal greeting (Cycle 2) stays as the main heading; the intro sits above it as the label, with its description below.

## Where the brief's examples were adapted (and why)
| Brief | What shipped |
|---|---|
| "...or import a gradesheet" | **Not used.** The app has no gradesheet import. Course-history empty state says: add a course or load suggested courses. |
| "Your course records are ready / Review your imported courses" | **Not used** (no import). Load Suggested Courses says what was added. Reserve this copy for a future import cycle. |
| Failed save: "existing records have not been intentionally changed" | Guest save (browser storage rejects a failed write whole): says previously saved records are unchanged. Cloud save: says nothing about server contents, since a dropped connection cannot prove it. Load-failure banner keeps its claim because `app.js` blocks all saves until a load succeeds. |
| "Your schedule is clear." | Deadline Tracker and dashboard card. The hero "schedule is clear" message was removed as redundant with the card. |
| "Your academic space is taking shape." (incomplete profile) | Used on the existing profile invitation. The Cycle 2 "incomplete records" message now says "Your course history is taking shape." so the line isn't used for two situations. |
| "Welcome back. Pick up wherever you left off." | Returning/long-absence greeting support line, login screen, welcome-back screen. |
| Completed: "One less thing to worry about." + "Your [Task] has been marked complete." | One toast with both, naming the real deadline. |
| Upcoming/overdue notifications | "Your CSE422 assignment is approaching." / "This deadline has passed. You can still update its status or review your schedule." Still derived from real deadlines; nothing stored or invented. |
| "Your hard work is showing." | Dashboard, under the CGPA, only when: a previous CGPA + credits were entered, at least one counted graded course exists, and the CGPA is higher than the previous one at displayed (2-decimal) precision. Says "Up 0.11 from the previous CGPA you entered (3.20)." |
| "Please check this information..." / "This information is needed..." | Where a field-specific message was possible it is used instead (e.g. "Enter your password to continue."). |

## Other wording changes
- Sign-in errors: no blame, next step stated, unknown codes keep the technical code in brackets (never a bare "Something went wrong"). Password reset no longer promises an account exists.
- Evening greeting "Ready to make a little progress?" -> "A quiet moment to review your progress." Approaching message now states the real count and 7-day window. Completion streak shows "Completion streak" instead of "0-day".
- Academic precision: "Path to Graduation" -> "Credit Progress"; the graduation-cap emoji is gone; "Estimated Courses Remaining" is labelled as an estimate; "late" completion -> "after the due time".
- Terminology: Course History / CGPA Calculator (not "CGPA tab"/"the table"), Degree Roadmap (not "Course Planner"), Log In / Create Account / Sign Out, "Reference Desk" (not "Academic Resources"), account-menu "Settings"/"Account settings" -> "Course & Reminder Settings" (that is what they open).
- Toasts stay on screen longer when they are longer (2.4 s minimum, 7 s maximum).

## One CSS fix (outside pure copy)
The Cycle 2 greeting block reuses the class `.db-hero`, which still had the old two-column grid, so in v7 the heading wrapped to "Welco/me." in a narrow column. Fixed with one scoped rule at the end of `styles.css`. The red top rule on that block is old and was left alone.

## Not verified / left alone
- **Reminder emails**: their wording is in `functions/lib/` (not in this zip), so it was not reviewed. Only the runner's operator test email exists here and was left alone.
- **Sidebar "Settings"** is a non-interactive label (no handler) from an earlier cycle. Not wired up, to avoid adding a settings feature; needs a decision.
- **Existing risk, not changed**: when a guest's records are adopted into a new account, the local copy is cleared immediately while the cloud save is debounced. If that first save failed, the local copy would already be gone. The toast now says "added to your account" but cannot confirm the save finished.
- Live Firebase (real sign-in, Firestore, email) was not exercised; sign-in flows were tested against a stub. Fonts/CDN scripts (gsap etc.) are blocked in the test sandbox, so animations (StrokeText, dials) were not seen.
- Tested at one desktop width (1360px); mobile layout of the new text not visually checked.
