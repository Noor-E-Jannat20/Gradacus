# Unresolved limitations (Cycle 9)

Ordered by how much they matter to a student's records.

1. **The security rules and the real Firestore SDK path were not executed.** Rules tests exist and are unrun (emulator unavailable). Browser tests used a faithful stand-in for Firebase, not the service. First step after receiving this: `npm run test:rules`, then one manual two-device check on a staging project.
2. **Conflicts are whole-account, not per record.** The student must pick one version; there is no merge of two edited versions. Chosen deliberately (merging cannot tell a deletion from an unseen record). The cost: someone who edits on two devices without syncing between them must discard one set, or copy values by hand from the downloaded file.
3. **No import.** Export exists; a downloaded file cannot be loaded back. Recovery from a file is manual.
4. **A device copy kept "separate" is stuck.** If a guest signs in to an account that already has records, the guest copy stays on the device and is never merged. It can be exported and viewed only in a guest session.
5. **One kept-copy slot per account per browser.** Two tabs on the same account in one browser share one unconfirmed-changes entry; the later write replaces the earlier. (The revision check still prevents either from overwriting the account unknowingly.)
6. **A kept copy exists only if this device stored it.** An edit made in the last 500 ms before a crash or a power cut, or when browser storage is full, is not recoverable and the app does not claim otherwise. Browsers do not always run `pagehide` handlers on mobile kills.
7. **Whole-account document, 1 MiB.** Saving is refused above 900 KB with a message. A long-term fix is splitting records into several documents; that is a migration and was not attempted.
8. **Idle-tab refresh is on tab focus or reconnect only**, not live. Another device's change reaches a tab that stays in view only when that tab next saves (then it is a conflict) or is refocused.
9. **Invalid deadline dates are reported by `inspectState` but not shown in the Deadlines screen.** They get no reminders. Only entry forms prevent them today.
10. **Account deletion leaves `reminderLog` entries**, and the runner's `functions/lib/` was not supplied, so the runner could not be reviewed. It writes with the Admin SDK and does not use `rev`; a future change that edits the `data` field from the runner would need to bump `rev`.
11. **Deleted accounts and backups.** Deletion is immediate in the app. Google's own backup and log retention is outside this project.
12. **Sign-in remains per tab** (`SESSION`), as designed in earlier cycles: closing the tab signs the student out.
13. **Limits are judgement calls.** Credits 0 to 30, previous credits 0 to 400. Easy to change in `integrity-core.js` (`LIMITS`).
14. **Dead module code.** `src/state.js`, `src/firebase.js`, `src/cgpa.js` carry the old unsafe save path and are not loaded. Marked, not deleted. `src/compute.js` has its own CGPA code, separate from the one in `app.js`; both now apply different strictness (only `app.js` uses the integrity checks).
15. **Browser coverage.** Headless Chromium only; no Safari, Firefox or real devices; fonts blocked in the sandbox.
16. **Rollout order matters** (see Security finding 3).
