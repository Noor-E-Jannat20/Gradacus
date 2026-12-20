# Supported and unsupported academic policies

**Gradacus cannot verify a university's rules.** It applies the rules the app already uses (established in earlier cycles) and says so. Always confirm against your institution's official regulations and degree plan. The app's own footer says this too.

## Supported (the rules Gradacus already applies, now also used in scenarios)
| Policy | How it is applied |
|---|---|
| CGPA | Weighted mean of grade points by credits, over all counted courses, including the previous record entered |
| Grade scale | The 13-grade scale on the CGPA tab (A+ to F). A grade not on it is not used |
| Credits earned | Any grade above F earns the course's credits |
| Previous record | Used only if previous CGPA (0 to 4) and previous credits (above 0, up to 400) are both valid |
| Credit values | Above 0 and up to 30 per course |
| **Repeating a course** | **The repeat replaces the earlier attempt. Only the repeat counts, even if its grade is lower.** The earlier attempt stays in Course History, marked as replaced |
| Course on or off | A course switched off in Course History does not count |
| Plan: prerequisites | A course must come after its prerequisites (completed, or in a strictly earlier semester) |
| Plan: semester size | At most 5 courses per semester (the roadmap's own limit) |
| Plan: past semesters | Earlier semesters are history; scenarios cannot edit them |
| Degree totals and course credits | From the bundled curriculum data (CSE 136, CS 124 credits) |

## Not supported (not guessed, not calculated)
| Policy | What happens instead |
|---|---|
| Best-of or average-of-attempts repeat rules | Not modelled. Only "latest attempt replaces" |
| Grade caps on repeated courses (for example a maximum grade after a retake) | Not applied. A scenario can use any grade |
| Limits on how many times a course may be repeated, or on repeated credits | Not checked |
| Withdrawn, incomplete, pass/fail, audit, waived or transfer-credit grades | Not on the scale; left out and reported |
| Probation, honours, dean's list or graduation CGPA thresholds | Not checked and never mentioned as a result |
| Semester credit-load limits set by the university | Not enforced. The "heavy semester" note compares credits with an even pace only (a pace figure that is not in the curriculum data) |
| Course offering schedules, seat limits, registration windows | Unknown. Any course is assumed available every semester |
| Co-requisites | Not in the data; a prerequisite must be in a strictly earlier semester |
| Prerequisite equivalences or waivers | Not modelled |
| Elective requirements | The data states none; "other credits" is the degree total minus listed compulsory credits, and the page says so |
| Courses taken before Gradacus that are only a credit total | Cannot be matched to courses; "not placed" may include courses already done |
| Custom courses | Credits as entered; no prerequisite data, so they cannot be checked |
| Enrolment | Gradacus never enrols anyone. A scenario does not register a course |
