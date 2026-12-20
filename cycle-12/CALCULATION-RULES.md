# How the scenario tools calculate

Everything is worked out in the browser from the records on the page. Nothing is sent anywhere. A scenario is a calculation on a copy; it cannot be saved.

## Grade scenarios (CGPA tab, "Scenario Explorer")
Steps are applied **in the order added**, each to a copy of the Course History. Four kinds:

| Step | What is changed in the copy | Refused when |
|---|---|---|
| A different grade | the course's grade | the grade is not on the scale; the course is switched off or is an earlier attempt; its credits are unusable (add a credits step first) |
| Different credits | the course's credits | credits are not a number above 0 and up to 30; the course is not counted |
| Repeating a course | the earlier attempt stops counting; a new row with the same code, the same credits and the chosen grade counts | the course has no counted grade, is already an earlier attempt, or was already repeated in this scenario |
| A proposed course | a new row with the typed code (optional), credits and grade | credits unusable or no grade chosen |

Both figures are then worked out with the app's own functions:

```
quality points = (previous CGPA x previous credits)  +  sum over counted courses of (grade points x credits)
credits attempted = previous credits + sum of credits of counted courses
CGPA = quality points / credits attempted          (shown with 2 decimals, exactly as the CGPA tab shows it)
credits earned = previous credits + credits of counted courses whose grade is above F
```
A course counts if it is switched on, has a grade on the scale and usable credits (the Cycle 9 rule). The previous record is used only if both numbers are valid (Cycle 9). "Higher / lower / the same" compares the two-decimal figures as shown.

**Proposed semester.** The proposed courses on their own: grade points x credits over credits, and the credits. The effect on the CGPA is the "in this scenario" figure, which includes everything else you tried.

**What the result always says:** Hypothetical; which records were used; each assumption in plain words; the rule and the arithmetic for both figures; what is missing (courses with no grade, no previous record, steps that were left out and why). It says the numbers show what would happen *if* the grades were earned, not that they will be.

## Plan scenarios (Degree Roadmap, "Plan Scenarios")
Steps are applied in order to a copy of the roadmap's semesters:

| Step | Rule |
|---|---|
| Leave a course out | removes it from its semester; refused for an earlier (past) semester or a course not planned |
| Move (postpone) | uses the roadmap's own check (`placeCourse`): refused if the target semester is past, full (5 courses), is where it already is, or if moving it would put it at or after a course that needs it, or at or before a prerequisite |
| Add | same check; a course whose prerequisite is neither completed nor planned **is allowed and flagged**, because it can be a real choice |

The saved and the scenario roadmap are both run through the roadmap's planning model (`buildModel`). The comparison shows:
- credits completed, in progress or planned, reached if the plan is followed, not planned yet, and compulsory credits not placed in any semester;
- where the plan ends, in words (for example "reaches 69 of 136 credits by Semester 6; 67 credits are not planned yet");
- semesters whose credits or course count change;
- problems **newly flagged** and problems **no longer flagged** (by the roadmap's own issue wording).

Formulas: credits still needed = degree credits - credits completed; credits not planned = credits still needed - (in progress + planned). These are the roadmap's rules, unchanged.

## Prerequisite chains
Starting from the chosen course, every prerequisite listed in the curriculum data is followed back through the courses that need others. Each course is shown as completed, in progress, planned (with its semester) or not placed. "Still to do" lists the unfinished ones in an order where each follows its own prerequisites.

**Earliest semester** = one semester after the latest of its prerequisites' earliest semesters, never earlier than the semester after the current one; completed prerequisites count as already satisfied. It is a **lower bound**: it assumes a prerequisite must be strictly earlier (no co-requisites in the data) and that every course is offered every semester (no offering schedule in the data).

## Guidance ("Worth looking at")
Shown only when a record points to something. Each item = what to look at + the evidence + one button that opens the tool pre-pointed at it (it never applies anything).

| Looks at | Appears when | Opens |
|---|---|---|
| Review the record | a course has a grade or credit value that cannot be used; or only one of previous CGPA / previous credits is filled | Course History / the field |
| Try grades | a course in the current semester has no counted grade | Scenario Explorer, on that course |
| Examine an arrangement | a course is planned before its prerequisite; or a semester lists more credits than an even pace; or an empty semester precedes a filled one | Plan Scenarios, pointed at it |
| Review a prerequisite | a planned course's prerequisite is neither completed nor planned | the prerequisite explorer |
| Check requirements | compulsory courses are neither completed nor placed | Plan Scenarios, "Add a course" |

At most four items per page, in that order. If none applies the panel says so. There is no motivational text.
