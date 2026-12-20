# Cycle 12 audit (done before any code was changed)

Starting point: the delivered Cycle 11 project. Baseline: `npm ci`, **550 unit tests passed**.

## What already existed

| Request | What the project already had | Decision |
|---|---|---|
| CGPA scenarios | A "Grade Scenario" panel (`fillWhatIf` / `runWhatIf`): one course, one grade, one number. It worked by **temporarily writing the hypothetical grade into the live record and putting it back**, synchronously. | **Replaced.** Same purpose, but done on a copy, with many steps and the explanation requested. The live-mutation approach is the thing the cycle's rule "never modify saved grades" forbids, so it was not extended |
| Repeats | Course History "Repeat" marks the earlier attempt as replaced; the CGPA ignores it. Footnote: repeats replace the old grade | The supported repeat policy, reused exactly |
| CGPA arithmetic | `tallyCourses()` / `priorInit()` (extracted in Cycle 11), `Integrity.courseStatus`, `Integrity.parseCredits` | **Reused** by injection; the new module contains no CGPA arithmetic and no copy of the grade scale (a test checks this) |
| Plan edits and checks | `plan-core.js`: pure `placeCourse`, `checkPlacement`, `blockerMessage`, `buildModel` (credits, requirements, graduation state, issues). The roadmap UI already applies a real change after its own check | **Reused** for every plan scenario; a scenario works on a copy of the semesters |
| Prerequisites | Direct prerequisites per course, and a per-course "ready / blocked / unverified" status in the roadmap | **Extended:** the transitive chain, an order, and an earliest semester were missing |
| Remaining credits, outstanding requirements, issues | Shown in the roadmap overview (`plOverview`) and its suggestion list | **Not duplicated.** Scenarios compare against the same model; guidance links into the tools |
| Contextual messages | Dashboard and roadmap messages, Cycle 11 observations | **Not touched.** Guidance here is a different thing: each item names one fact in the records and opens one tool |
| Notifications | Deadline reminders | Not touched |

## What was genuinely missing (and so built)
1. A scenario that combines several hypothetical changes: different grades, different credits, a repeat, and a proposed semester, with a full explanation.
2. A plan sandbox: leave a course out, postpone it, add one, and compare with the saved roadmap.
3. A prerequisite explorer that follows the whole chain.
4. Guidance that points at specific records and opens the right tool.

## What was deliberately not built
- Any "apply this scenario to my roadmap/records" button. The roadmap's own controls remain the only way to change a plan, so a scenario cannot change anything by itself.
- Saving or sharing scenarios; several scenarios side by side.
- "What semester GPA do I need to reach X?" (a reverse calculator). Not asked for here; it would invite goal pressure. Listed for a future cycle.
- Offering schedules, co-requisites, credit-load limits, grade rules the app does not already apply (see POLICIES.md).
- Any AI or external service. All logic is deterministic and local.
