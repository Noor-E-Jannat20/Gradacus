# Cycle 10 — Curriculum data limitations

Source: `src/data/curriculum.json`, version 2026-09-28, compiled from public BRACU pages. Everything below was measured from that file. The planner uses only what the file says and never fills a gap with a guess.

## What the data contains
- 61 courses: code, name, credits (60 courses at 3, one — CSE400 — at 4), lab flag, project flag, prerequisite list.
- 51 courses list one or more prerequisites. Two list two (CSE330: MAT216, CSE221; CSE427: CSE221, STA201). The longest prerequisite chain is 7 courses.
- Foundation, core and elective course lists per program (CSE 61 courses, CS 59). Every prerequisite points at a course that exists, and none points outside its own program's list. (Checked by a test.)
- Program totals: CSE 136, CS 124 credits.

## What it does not contain, and what the planner does about it
| Limitation | Consequence | Planner behaviour |
|---|---|---|
| **An empty prerequisite list cannot be told apart from "unknown".** 10 courses have none listed (ENG101, MAT110, PHY111, STA201, DEV101, HUM103, CSE101, CSE110, CSE490, CSE491) | A course may still have a prerequisite the data lacks | Shown as "No prerequisites listed", never "none". Such courses are never blocked |
| **No co-requisites** | A prerequisite taken in the same semester might be allowed by the university | The rule is: a prerequisite must be completed or in a strictly earlier semester. Same-semester is refused. This is the one assumption that blocks; it is stated in every refusal message |
| **No "either/or" prerequisites** | The two multi-prerequisite courses are treated as needing both | As listed |
| **No offering schedule** (which semesters a course runs) | Cannot say a course is unavailable in a given semester | Not checked, not implied |
| **No stated elective requirement.** The elective list is a pool, not a rule | The number of elective credits is unknown | Shown as "credits beyond the compulsory list" = program total minus compulsory credits (CSE 24, CS 39), labelled **derived**, with a reminder to check the degree plan |
| **A compulsory course can depend on a non-compulsory one.** CS: CSE421 (compulsory) needs CSE320, which is only an elective for CS | A student following the compulsory list literally would meet a hidden requirement | Surfaced under "Also needed as prerequisites" (computed from the data, transitively) |
| **Courses taken before Gradacus have no code.** Previously completed credits are a number, not a list | Cannot tell which compulsory courses they cover | Counted in completed credits; the requirements view warns that some "not recorded" courses may already be done. A missing prerequisite warns and asks for confirmation instead of blocking |
| **Course History has no semester field** | Cannot say which semester a completed course belonged to | "Completed so far" is one summary node, not invented semesters. Earlier planner semesters are compared with the records course by course |
| **No calendar** (no intake, term dates, or duration) | No graduation date can be given | Projection is expressed in semester numbers only: "reach N of 136 credits by Semester S" |
| **No course difficulty or workload data** | Cannot judge a semester's difficulty | "Heavier than an even pace" compares credits only. Pace = program credits ÷ 12 semesters, flagged above that plus one 3-credit course (3 credits). The 12 is the roadmap's existing pacing figure; it is not in the curriculum data. The wording says it is not a difficulty judgement |
| **Custom courses have no prerequisites** | Cannot be checked | "Prerequisites not entered"; not suggested; flagged if code, name or credits are missing |
| **Data is a snapshot** (2026-09-28) | Curricula change | Version shown on the page; the page tells students to confirm with advising |
