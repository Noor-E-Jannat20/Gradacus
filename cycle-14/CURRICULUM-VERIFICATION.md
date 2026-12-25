# Curriculum verification report (Cycle 14, §5)

**Version:** `2026-12-24` (was `2026-09-28`). **Verification is partial** and says so in the data (`verification` block in `src/data/curriculum.json`) and on the Roadmap.

## Sources used (official only)
| Source | Retrieved |
|---|---|
| BRACU CSE department undergraduate course list with prerequisites, `cse.bracu.ac.bd/undergraduate/program` | stored copy dated 2026-10-11 |
| Department course page for CSE220 (marked "Offered: Fall 2026 (current)") and the department's course-sequence change notice | seen in search results |
| BRAC University CSE programme list, `bracu.ac.bd/node/796` (136 credits) | stored copy, retrieval date not stated |
| BRAC University CS programme list, `bracu.ac.bd/node/799` (124 credits) | stored copy, retrieval date not stated |
| BRAC University CSE typical course sequence (degree plan PDF) | stored copy, retrieval date not stated |

Third-party sites (document-sharing sites, rankings portals, other universities) were seen in search results and **not used**.
The retrieval tool returns stored copies; the live pages may differ. The department site itself disagrees with itself in places (below).

## Findings
**Programme contents (CSE).** The dataset's 37 compulsory courses equal the 37 courses named in the official degree plan exactly. Every credit value matches (all 3, CSE400 = 4). Course names spot-checked clean. Totals 136 (CSE) and 124 (CS) match.
The 24 "derived elective credits" equal exactly the unnamed slots in the degree plan: eight 3-credit slots (three humanities, one communication, one social science, two non-major electives, one CSE elective). The derivation is consistent; the rules for choosing those electives are not on the pages retrieved and remain undocumented.

**Prerequisites (26 CSE courses compared with the department catalogue).**
| Result | Courses |
|---|---|
| Matched the catalogue list page (13) | CSE110, CSE111, CSE220*, CSE221, CSE251, CSE321 (hard part), CSE340, CSE350, CSE360, CSE370, CSE422, CSE460, CSE470 |
| Dataset differed from the catalogue; **corrected** (8) | CSE220* (adds CSE230), CSE260 (CSE251, not CSE111), CSE320 (none, not CSE221), CSE330 (MAT216 only), CSE331 (CSE221, not CSE230), CSE420 (CSE321, CSE331, CSE340), CSE461 (CSE260, CSE341, CSE360), CSE471 (CSE370, not CSE470) |
| Catalogue silent, so **unverified**, dataset value kept and flagged (2) | CSE230, CSE400 |
| Catalogue gives only a **soft** prerequisite (SP), so **unverified**, value kept (3) | CSE250, CSE341, CSE421 |
| Official sources **disagree** with each other, **unverified**, value kept (1) | CSE423 |

\* CSE220 matched the catalogue *list page* but that page lags the department's own current course page (CSE111 and CSE230) and its published notice, so it was changed on those two.
Totals: 20 confirmed (the 13 matches, which include CSE220, plus the 7 other corrections), 6 unverified.

Consequences of the errors that were fixed: the planner would have blocked valid plans (CSE320 needing CSE221; CSE330 needing CSE221) and accepted invalid ones (CSE420 with only CSE331; CSE260 without CSE251).

**Unknown vs confirmed absence.** Previously an empty list meant "none listed" only. Now a course is flagged `prereqsConfirmedNone` **only** where the catalogue explicitly says N/A (CSE110, CSE320); the Roadmap shows "No prerequisites (department catalogue)" for those and keeps "No prerequisites listed" (explicitly not a guarantee) for all others.

**CS programme.** All compulsory major courses are present. Two differences remain: the official page lists PHY112, MAT120, MAT215, MAT216 and STA201 as *recommended*, while the dataset treats them as compulsory foundation for both programmes (the foundation list is shared; no CS degree plan was retrieved), and the official CS elective list includes CSE101 and CSE371, which were **added** to the CS elective pool.

## Not verified / not done
- Prerequisites of the other 35 courses (mostly electives); course names beyond the spot-check; elective rules; lab flags; which courses are offered in which semester (the dataset says it has no offering schedule).
- Soft-prerequisite meaning: the retrieved pages do not define SP, so it is not modelled and nothing was assumed.
- Whether any page is newer than its stored copy. **Before relying on this, re-check the live department catalogue** (steps in the data's `verification.sources`).
- Other programmes (the dataset has only CSE and CS).

## Effect on the app
`curriculum-data.js` regenerated; version shown on the Roadmap now reads that some prerequisites were re-checked on 2026-12-24 and others have not been. 11 tests that used the real data as examples were updated, each reasoned from the corrected data (see TEST-REPORT.md); 8 new guard tests check the verification record. One earlier-cycle browser expectation (Cycle 12 P4) cited the erroneous CSE320→CSE221 link; the behaviour it tests still works, with CSE331 as the correct example.
