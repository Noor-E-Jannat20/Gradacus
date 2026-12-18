# Cycle 12 audit — starting from Cycle 11

Starting project: `Gradacus-v15-cycle11.zip`. Cycle 11's audit, notes, data interpretation and known limitations were reviewed before implementation.

## Existing capabilities retained

| Existing area | Existing behaviour | Cycle 12 decision |
|---|---|---|
| CGPA arithmetic | `tallyCourses()` is the shared source of quality points, attempted credits and earned credits. It uses `Integrity.courseStatus()` and the established grade scale. | Reused directly for all scenario baselines and grade-change previews. |
| Single-course grade preview | The CGPA page already allowed a hypothetical replacement grade for one recorded course. | Retained and made non-mutating by calculating against a cloned array. |
| Target CGPA calculator | Existing target-average tool remains in place. | Not duplicated or rewritten. |
| Academic Insights | Cycle 11 provides historical reconstruction, comparisons and data-based observations. | Left unchanged; no new notification/message layer added. |
| Degree Roadmap | `PlanCore` models credits, requirements, prerequisite states, semester loads and course moves. | Reused to preview moving an already-planned course without saving it. |
| Curriculum and prerequisites | Existing embedded BRACU curriculum data and custom-course metadata. | Read only. Unknown prerequisite/credit data is surfaced as unverified rather than inferred. |
| Persistence | Cycle 9 persistence pipeline owns saved state. | No schema, Firebase, authentication or persistence changes. |

## Genuine gaps addressed

1. No multi-course semester-result calculator existed; the existing grade preview covered one recorded course at a time.
2. No temporary alternative-roadmap preview existed. The roadmap could be edited directly, but there was no isolated what-if move that left the saved plan untouched.
3. Scenario results did not have a consistent explanation of baseline, assumptions, formula and hypothetical status.

## Deliberately not implemented

- Institution-specific repeat/retake policy simulation. Cycle 11 records the app's current retake treatment, but the project does not contain a verified institutional policy specification. The scenario tool states this limitation rather than treating the app's current behaviour as official policy.
- AI or external academic-record processing.
- A new notification system, additional dashboard insights, enrolment or persistence of scenario drafts.
- Automatic edits to Course History or the Degree Roadmap.
