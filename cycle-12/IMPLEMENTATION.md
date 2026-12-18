# Cycle 12 implementation — Guided Academic Assistance

## 1. Multi-course CGPA scenario

The CGPA page now has a temporary semester scenario builder. Students can add/remove hypothetical course rows, enter a course code/name, credits and grade, and calculate the cumulative result. Curriculum credits can be filled when a known course code is entered and the credit field is blank. Duplicate scenario courses and courses already counted in the real record are rejected to prevent accidental double counting.

The current record is tallied with the existing `tallyCourses()` and `priorInit()` functions. Hypothetical rows are appended only to a new in-memory array; the existing state array is not edited. The new pure `GradacusScenarioCore` validates the baseline and scenario inputs and calculates the weighted result. Clearing/removing rows discards the temporary scenario.

The existing one-course grade preview is retained. It now calculates from a cloned course array instead of temporarily mutating a real in-memory course object.

## 2. Alternative roadmap preview

The Degree Roadmap now includes a temporary move preview. It removes the selected course from a cloned semester list, then asks the existing `PlanCore.placeCourse()` to place it in the chosen semester. That call runs the established prerequisite/order checks. If blocked, the existing blocker explanation is shown. If valid, the UI compares source/destination semester loads and overall planned credits using `PlanCore.buildModel()`.

The temporary model is never assigned to `state.planner`, passed to `saveState()`, or sent to Firebase. It cannot enrol a student.

## 3. Calculation explanation

The scenario output identifies itself as hypothetical, lists every course/credit/grade assumption, reports the baseline attempted credits and quality points, explains the weighted-grade formula, and states that no saved record changed. Results follow the CGPA page's two-decimal display convention.

## 4. Policy boundaries

- Grade points: existing Gradacus grade scale only.
- Credits: student-entered values, or existing curriculum credits when known.
- Included baseline records: exactly those counted by `Integrity.courseStatus()` and `tallyCourses()`.
- Prior CGPA/credits: included through `Integrity.effectivePrior()` and `priorInit()`.
- Repeat/retake: not projected. No verified institutional policy data is present in this project; the tool says so explicitly.
- Prerequisites: existing roadmap/curriculum rules. Unknown prerequisites remain unverified; the tool does not invent requirements.
- Projections: estimates based on stated assumptions, never guarantees.

## 5. Responsive behaviour

Scenario rows use a multi-column layout on wider screens and stack on narrow screens. The roadmap move controls similarly stack on narrow screens. Automated real-device testing was not available in this run.
