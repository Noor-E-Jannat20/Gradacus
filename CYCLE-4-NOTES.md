# Accessibility, personal preferences and progress recognition (Cycle 4)

Builds on Cycles 1-3. No new database, collection or Firestore rule. Reminder service untouched.

## New files
| File | Role |
|---|---|
| `preferences-core.js` | Pure: defaults, validation, sparse update, date/time display formats. Tested (`src/preferences-core.test.js`). |
| `preferences.js` | DOM: reads/writes `state.prefs`, sets `data-density / data-motion / data-text` on `<html>`, renders the Settings section. |
| `progress-core.js` | Pure: achievement catalogue, "what is new" detection, section content. Tested (`src/progress-core.test.js`). |
| `progress.js` | DOM: runs detection after each save, shows the one-time message, renders "Your Progress, Your Pace". |

## 1. New preferences (Settings > "Your Gradacus Experience")
| Preference | Options | Default |
|---|---|---|
| Greeting style | Warm and Conversational / Simple and Professional | Warm (unchanged Cycle 2-3 wording) |
| Information density | Comfortable Spacing / Compact Layout | Comfortable (= today's layout) |
| Text size | Standard / Larger (root font 112.5%) | Standard |
| Motion | Standard / Reduced (the device's own reduced-motion setting is always honoured) | Standard |
| Date format | Dec 13, 2026 / 13 Dec 2026 / 2026-12-13 | Dec 13 (as before; year only when not the current year) |
| Time format | 12-hour / 24-hour | 12-hour |
| Upcoming deadlines in Notifications | Off / 3 / 7 / 14 days | 7 (was fixed at 7) |
| Progress recognition | On / Off | On |

Existing reminder choices were **moved** into the same Settings dialog, not duplicated: email on/off, default reminder times (`state.deadlines.prefs`, read by the reminder service) and the "urgent" window. In-app (Notifications panel) and email are labelled separately. Not offered: reminder *frequency* (the service sends per-deadline reminder times only), browser/push channels (removed in an earlier cycle).
The sidebar "Settings" label (inert since Cycle 3) now opens the dialog; the account-menu and Deadline Tracker entries are renamed "Settings" because the dialog now holds everything.

## 2. Accessibility improvements
- Skip link; one `h1` per view (page title in the app, product name on sign-in); roadmap `h4` -> `h3`; landmarks on the sign-in screen; `aria-current="page"` on the active section tab.
- Settings/deadline dialog: `role=dialog`, `aria-modal`, labelled by its title, focus moves in, Tab/Shift+Tab trapped, Escape closes, focus returns to the opener, close button named.
- Every label tied to its control (automatic for older markup); names added to the CGPA table inputs, deadline check buttons, icon-only buttons (calendar arrows, delete, subtask remove), custom-reminder inputs; chips expose `aria-pressed`.
- Validation: the deadline form now shows one inline `role=alert` message, marks the field `aria-invalid`, and focuses it (was a toast). Sign-in errors are `role=alert`. Toasts are `role=status`.
- Contrast: muted text, dim text and "Med/Low" priority colours deepened to reach 4.5:1 (same hues).
- Text scaling, reduced motion (preference + OS), visible focus kept (nothing removed).
- Fixed an existing mobile bug: the bottom navigation showed only "Dashboard" (each tab was screen-wide). Also `rmEsc` on course-code input values (unescaped before).

## 3-6. Progress recognition: logic
Achievements are **derived from real records**; the only stored thing is `state.progress = { seen: [ids] }` (what was already acknowledged).
| Achievement | True when |
|---|---|
| First course record added | at least one counted course has a grade (suggested courses without grades do not count) |
| Academic profile completed | preferred name and current semester set |
| First CGPA calculated | a CGPA exists |
| First semester planned | a course is placed in a roadmap block (empty auto-created blocks do not count) |
| First deadline added / completed | any deadline exists / one is completed |
| Several tasks completed | 5 completed (constant `SEVERAL_TASKS`) |
| Semester plan completed | every planned course in a block has a grade |
| Returned to update your records | session began after a 3+ day break and the student then changed records |

- Messages: "Every beginning counts." (first graded course) and "You've started charting the road ahead." (first semester planned) appear once, as a toast. Completing a deadline keeps its existing toast; "Your hard work is showing." and "Welcome back..." keep their Cycle 3 logic.
- The first time an account/guest copy is looked at, what is already true is marked as seen **silently**, so nothing is announced for old history. Once seen, a message never repeats, even if records are removed and re-added.
- If Recognition is off: no messages, no Progress section, no completion streak, CGPA note shows the plain fact only, and the generic first-time/"completed tasks" dashboard lines are hidden. "Hide" on the section does the same.
- The section lists only what has been reached (never what is missing), recently completed deadlines (3), and present-state counts. It replaces the Cycle 2 "Marked so far" line (`dashboard-core.milestones()` is kept and tested but no longer rendered).
- No rankings, comparisons, level, score or streak reset. Repeats do not count twice (replaced attempts are excluded).

## 7. Storage / configuration
- `state.prefs` (sparse: only non-default values) and `state.progress` live in the existing state document (Firestore `users/{uid}.data`, or the guest localStorage copy). No migration, no new field, no rules change. Accounts: restored on login, synced across devices. Guests: this device only, and the dialog says so. Reset deletes `state.prefs` and resets default reminder times and the urgent window; it never touches records or the email on/off choice.
- Run `npm run bust` (or `node scripts/cache-bust.mjs`) after editing; four new scripts are listed in `index.html` before `dashboard.js`.

## 9. Testing report
Automated (`npm test`): 163 unit tests pass (117 existing + 46 new). Browser (headless Chromium, Firebase stubbed with a shared in-memory store, 1360px and 375px): all passed.
| Area | Result |
|---|---|
| Greeting styles, live and after reload | pass |
| Compact density (dashboard 1100px -> 1008px; font size unchanged) | pass |
| Reduced motion: attribute, transitions off, scroll behaviour; OS setting honoured under Standard | pass |
| Date/time formats on cards; stored `due` string unchanged | pass |
| In-app notification window (7d lists, 3d/0 do not) | pass |
| Guest: email control disabled, prefs only in guest copy, none in a separate key | pass |
| Account: prefs in cloud doc, restored on a second "device", reset on sign-out, new account gets defaults | pass |
| Recognition: shown once, not after reload, silent baseline for existing data, hidden when off | pass |
| CGPA, courses, deadlines, planner identical before/after every preference and after reset | pass |
| Keyboard: skip link, visible focus on 40 consecutive tab stops, dialog trap and focus return, radios by arrow keys | pass |
| Larger text: no horizontal overflow on all 5 pages at 1360px and 375px; Settings dialog at 375px | pass |
| axe-core (WCAG 2 A/AA, 2.1 A/AA, best practice) on sign-in, 5 pages, 2 dialogs | 0 violations (Cycle 3 build: 1-7 per page, incl. critical) |
No claim of WCAG conformance is made: axe finds only part of the issues.

## 10. Not implemented / not verified
- Reminder frequency; browser/push notifications (not supported by the service).
- "Academic records successfully imported" and its message: no import feature exists.
- "Recently added course records": course records carry no dates, so the section shows current counts instead. Adding a date would be a schema change.
- "First academic roadmap created" is the same event as "first semester planned" in this app, so it is not listed twice. "Reviewing academic progress" is not tracked (visiting a page should not earn anything).
- Native date/time pickers in the deadline form follow the browser/OS locale and cannot follow the preference. Reminder emails keep their own formatting (`functions/lib` is not in the zip).
- Not tested: real screen readers (NVDA/VoiceOver/TalkBack), real Firebase, real mobile devices, Firefox/Safari, Windows High Contrast, fonts (blocked in the sandbox, fallbacks used), zoom/200% browser zoom, `prefers-reduced-motion` on real hardware.
- Dialog re-renders (e.g. after "Add" a course) move focus to the dialog title rather than the control just used.
- Existing completion streak is kept (non-punitive wording) but is hidden when Recognition is off; owner may want to retire it.
- `rubber-segment.js`, `comet-dial.js`, `stroke-text.js`, `grainient.js` are not active in the current UI and only read the OS motion setting.
