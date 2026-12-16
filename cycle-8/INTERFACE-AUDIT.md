# Cycle 8 — Interface consistency audit

Method: computed-style measurements of every button, card, field and heading on each page (`style-audit-before.json` / `-after.json`), screenshots of empty and populated accounts at 1366, 768 and 390px, and a read of the HTML, JS and CSS. Cycle 7 was the baseline (250 tests passing, build passing).

| # | Area | Finding in Cycle 7 | Cycle 8 action |
|---|---|---|---|
| 1 | Navigation | Settings had three openers: sidebar, account menu and a "⚙ Settings" button on Deadline Tracker | The page button now appears only at 820px and below, where the sidebar footer is hidden. One visible opener per layout |
| 2 | Navigation | Dashboard Quick Access repeated "Reference Desk", a sidebar destination | Removed |
| 3 | Navigation | Roadmap had two identical "Add Semester" controls | Kept the toolbar button; removed the dashed tile |
| 4 | Navigation labels | "View all →" on two different cards pointed at different pages | "View Roadmap →", "View Deadlines →", "View Course History →" |
| 5 | Navigation labels | Planner link to the Reference Desk used ↗ (external-link arrow) | "Open the Reference Desk →" |
| 6 | Navigation | Active state | Already consistent (one `aria-current`, one `.active`); verified by browser test on all three widths. No change |
| 7 | Cards | Card titles in three styles: serif 15.2px (panels), sans 13.76px (dashboard), sans 14.4px (Reference Desk groups), plus the Progress card | One serif title style |
| 8 | Cards | Reference Desk was the only page with its heading inside the panel | Heading moved out, like the other pages |
| 9 | Buttons | Radii 0 / 5 / 6px; heights 31 / 33 / 36 / 37px; Grading Scale toggle in Arial | Quick Access and tiles use `--r-sm`; toggle uses `--sans`. Heights left as they were, except a 44px tap target on touch |
| 10 | Buttons | Five identical filled Quick Access buttons; "Quick Entry" and "+ New Deadline" both filled side by side | Quick Access: one filled recommended action, rest secondary. Deadline: "Add" is secondary, "+ New Deadline" primary |
| 11 | Buttons | Labels mixed "+ Add course" / "+ Add Semester" / "Delete semester" | Title Case for action buttons |
| 12 | Forms | Inputs at 5px radius, buttons at 6px | Both use `--r-sm` |
| 13 | Tabs | Deadline List/Calendar toggle exposed no state to assistive tech | Added `aria-pressed` |
| 14 | Tooltips | Native `title` only; bell and avatar had none | Added titles. No new tooltip component |
| 15 | Confirmation | Eight toasts lacked a closing full stop; toast sat under the bottom bar on ≤820px (toast bottom 1004px vs bar top 964px at 768px) | All end with a full stop; toast now above the bar (940px vs 964px) |
| 16 | Empty states | Four patterns with different size and colour | One shared rule |
| 17 | Loading | No loading indicator existed; Log In only disabled the button | Shared `.btn[aria-busy]` ring, wired to Log In / Create Account |
| 18 | Focus | Focus ring varied by component | One ring on every control in the page, dialogs and menus |
| 19 | Touch | Icon buttons, small buttons and the scale toggle were 30px or less | 44px tappable height, look unchanged |
| 20 | Hierarchy | CGPA, the key figure, sat below a 36-row table | Summary row at the top, Overall CGPA first and largest |
| 21 | Hierarchy | Credit Progress card and the degree-progress ring showed the same percentage and credits | Ring removed. Remaining courses estimate kept |
| 22 | Hierarchy | CGPA-specific footer note appeared on all five pages | Moved to the CGPA page; every page keeps one verification line |
| 23 | Markup | Decorative `<span class="dot">` in headings (hidden since Cycle 6); several inline styles | Removed / replaced with classes |

Deliberately unchanged: nav names and section taglines (pinned by `brand-voice.test.js`), onboarding, the Progress recognition system, contextual messages, dialog focus restoration, and all calculations.
