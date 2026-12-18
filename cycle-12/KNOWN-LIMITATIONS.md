# Cycle 12 known limitations

1. Repeat/retake scenario calculations are not supported because the project does not contain a verified institution-specific repeat policy. Existing Gradacus retake handling remains unchanged.
2. The multi-course semester calculator accepts hypothetical course labels, credits and grades. A typed course label is not proof that a course is offered or that its credit value is official.
3. Curriculum data may be incomplete or outdated. Students must confirm course availability, prerequisites and degree requirements with their advising sheet and official university sources.
4. The roadmap sandbox previews moving one existing planned course at a time. It does not create a full alternative roadmap draft, change the degree program, or register/enrol the student.
5. No physical phone/tablet, screen reader, Firefox or Safari testing was completed in this run.
6. Screenshots of completed in-app scenarios could not be captured: the local browser navigation attempt was blocked by the execution environment, and package installation did not complete. No mock screenshot is presented as a real app capture.
7. Full Vitest and Vite production-build runs could not be completed because `npm ci` timed out and left the local install without the `vitest` and `vite` executables. See `TEST-REPORT.md` and `build-results.txt`.
