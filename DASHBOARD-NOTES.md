# Personalised dashboard (Cycle 2)

Builds on Cycle 1 (profile + onboarding). No new database, no new settings screen, no schema migration.

## Where things live
| File | Role |
|---|---|
| `dashboard-core.js` | Pure logic, no DOM/storage: time-of-day, visit kind, greeting, the single contextual message, milestones, quick-action choice, empty-state copy. Unit-tested in `src/dashboard-core.test.js`. |
| `dashboard.js` | Renders the greeting block, message, context-aware quick actions and the milestone line. Records the visit once per session. |
| `app.js` -> `dbRender()` | Existing function, refined: collects real facts, shows `--` + an explanation for unknown values (never 0), and hands the facts to `gradacusDashboard.render()`. |
| `onboarding.js` | One added line in `prepare()` (starts the visit record). It no longer writes the dashboard heading; `dashboard.js` owns it. |
| `index.html` / `styles.css` | Hero markup (label, heading, supporting line, description, message) and one CSS block at the end. |

## Data
- `state.activity = { firstDay, lastDay, prevDay }` (local calendar days, `YYYY-MM-DD`). Top-level key in the existing state document, so it syncs with the account or lives in the guest copy. Written at most once per day, so refreshing never changes the greeting. It does not count as "work" for guest-to-account migration.
- A user who existed before this update has no record: `firstDay` stays `null`, so they are never greeted as new.
- The preferred name, program, semester and goals still come from Cycle 1 (`state.profile`, `state.program`, `state.planner.currentSemester`).

## Greeting rules
| Situation | Heading / supporting line |
|---|---|
| First calendar day of a new account or guest | "Welcome, Name." / "Your academic space is ready." |
| 3-13 days since previous visit | "Welcome back, Name." / "Let's pick up where you left off." |
| 14+ days since previous visit | "Welcome back, Name." / "You can pick up wherever you left off." |
| Otherwise, by local hour (05-11, 12-16, 17-04) | "Good morning/afternoon/evening, Name." / "Ready for a new day?" / "Let's see how things are progressing." / "Ready to make a little progress?" |
| No preferred name | Same, without the name ("Good morning."), never "undefined" or a dangling comma |

The label and description below the heading are fixed. Thresholds are constants at the top of `dashboard-core.js`.

## The one contextual message (first match wins)
first-time (nothing recorded, new) > overdue deadline > deadline within 7 days > completed tasks > incomplete records (some grades entered, some rows blank, or a half-filled prior CGPA) > clear schedule. Nothing is shown if none applies. Overdue wording is calm and never says "late/behind/failed".

## Empty and incomplete data
- CGPA, completed/remaining credits and progress % show `--` plus the specified wording until a counted grade or prior record exists.
- "Current semester" is shown only if the student set it. The roadmap's estimated semester is deliberately not used here.
- Courses with no credit information in the semester card show `-- cr` and are left out of the total.
- Milestones (first course record, CGPA calculated, first semester planned, first deadline completed, semester plan completed) are derived from real data and shown quietly; nothing is compared with other students.

## Intentional changes to existing dashboard pieces
- The fourth stat tile was a second copy of the CGPA; it is now "Current semester".
- The "Current Semester" card uses the student's own semester when set; with none set it falls back to the first planned block as before (tagged "Planned").
- Quick Access gains up to two context actions in front of the existing three: "Complete Academic Profile" (opens the existing profile editor) and "Add Courses" / "Calculate CGPA".
