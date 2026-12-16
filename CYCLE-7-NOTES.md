# Cycle 7: Personal Experience Refinement

Tests: 250 passing (was 221). `npm run build` succeeds.

## 1. Progress section ("Your Progress, Your Pace")
- Opens with a line addressed to the student by name, shown only once something has been reached.
- Recent completions read "Today" / "Yesterday" before falling back to the date (`<time>` element for assistive tech).
- The footer snapshot says "6 courses graded". It no longer says "36 course records", because that count is the whole degree list and said nothing about progress.
- The empty state addresses the student by name and still lists nothing that is missing.
- The "Your direction" card (program, semester, goal, interests) moved out of the greeting into its own card beside the CGPA. The greeting went from seven stacked lines to four.

## 2. Completion streaks removed
- Dashboard streak card, all streak CSS and the streak calculation are gone.
- `src/no-streaks.test.js` fails if streak wording or markup returns in any student-facing file.
- Nothing was stored for streaks (they were computed from `completedAt`), so there is no data to migrate.
- Finding: the Deadline Tracker chart function `renderViz()` is never called anywhere (it was already unreachable in Cycle 6). Its streak panel is removed and replaced by a neutral "Completed" panel (count + most recent). That panel cannot currently be seen or tested. Decision for you: wire `renderViz()` up, or delete it.

## 3. Onboarding
- Back keeps what was typed on every step (previously lost).
- An error clears as soon as the field is edited (onboarding and profile editor).
- Mobile keyboards show Next / Done on the Enter key.
- When onboarding ends, focus moves to the dashboard heading instead of falling to the page.

## 4. Dialog focus restoration (new `focus-restore.js`)
Reproduced and fixed, each verified in headless Chromium:
| Case | Before | After |
|---|---|---|
| Finish onboarding | page body | dashboard heading |
| Save profile from the "Set up my profile" invitation | body | dashboard heading |
| Save profile from "Complete Academic Profile" | body | dashboard heading |
| Esc on Settings opened from the account menu | body | account button |
| Cancel on a profile dialog opened by keyboard | worked | still works |
Mechanism: remember the opener plus a selector that can find its replacement after a re-render; fall back to the page heading; retry shortly after close (saving re-renders the dashboard); never steal focus from something the person has moved to. Tab trapping now also counts textareas and links. Quick-action buttons keep focus across dashboard re-renders.

## 5. Contextual messages
- Overdue / upcoming / completed messages name the real deadline and course and use relative days: "“Lab 3” (CSE220) was due 2 days ago."; "“Quiz 2” is due tomorrow, and 2 more are coming up in the next 7 days."
- Returning students see "Your records are just as you left them." (no count of days away).
- A completion is mentioned only for 3 days, with the next deadline.
- Removed: the "completed tasks are adding up" message that repeated unchanged every day, and the "add your remaining course records" message that was permanently true for anyone with the default degree list.
- New, specific "incomplete" messages: partly filled previous CGPA, or an earlier semester with ungraded courses. Current and future semesters are never nagged.
- Completing the last open deadline says so.
- The generic wording remains as the fallback when item details are unavailable.

## 6. Touch targets (found by emulated-phone audit)
Text links were 14-15px tall, header buttons 30px, quick actions 33px. Quick actions now 44px; links and header buttons keep their look but have a 44px tappable area (hit-tested).

## 7. Real-device usability testing: NOT DONE
Not performed: no physical devices or participants were available. The checks above ran in headless Chromium with phone viewports and touch emulation, which cannot reveal real keyboard, font-rendering, notch, gesture or performance problems. See `USABILITY-TEST-PLAN.md` for a ready-to-run protocol.

## Known gaps
- `renderViz()` is unreachable (above).
- Hide/focus behaviour was checked with a keyboard and with pointer clicks in Chromium only, not in Safari or Firefox.
- Skip-link and the footer text link are below 44px on phones (the skip link appears only on keyboard focus).
