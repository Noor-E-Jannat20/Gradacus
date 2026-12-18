# Cycle 12: Guided Academic Assistance

Added a multi-course, non-persistent CGPA semester scenario explorer and a temporary Degree Roadmap course-move preview. Both reuse existing calculation and prerequisite logic. The original one-course grade preview remains available and now calculates against a clone rather than mutating the live record.

No Firebase, authentication, persistence schema, real academic record or saved roadmap changes were made. Repeat-policy projections are explicitly unsupported because verified institution-specific policy data is absent.

See `cycle-12/AUDIT.md`, `IMPLEMENTATION.md`, `MODIFIED-FILES.md`, `TEST-REPORT.md`, `KNOWN-LIMITATIONS.md` and `screenshots/README.md`.

Validation completed: JavaScript syntax checks and four direct scenario-core smoke cases. Full Vitest, production build, browser regression, screenshots and physical-device testing remain unverified due to environment/dependency limitations; see reports.
