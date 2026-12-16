# Synchronisation and recovery test results (Cycle 9)

## How these were run, and what they are not
- **Unit level**: `src/sync-reliability.test.js` uses an in-memory Firestore with real optimistic-concurrency transactions and two simulated devices. 57 tests, all pass.
- **Browser level**: `cycle-9/browser-tests/run.py` drives the **real** `app.js` in headless Chromium (Chromium 158) against `fake-firebase.js`, a stand-in for the Firebase SDK that shares state between tabs through `localStorage` and enforces the same rule as `firestore.rules` (first write rev 1, then exactly +1). **77 checks, 0 failed, 0 page errors.**
- **Not tested**: the real Firebase SDK and Firestore service (the sandbox has no access to them), real network loss, Safari, Firefox, real phones. "Tab" stands for "device" in the two-device tests.

## Results (browser; numbers match `browser-click-through.txt`)

| # | Scenario | Result |
|---|---|---|
| A1 to A3 | New account, edit, reload | PASS. Revision 1 then 2, one write per edit; **reloading and opening the app wrote nothing** |
| A4 | Edit while offline | PASS. Never showed "All changes saved"; edit kept on device; saved and confirmed on reconnect; device copy removed after confirmation |
| A5 | Commit lands but the answer is lost | PASS. Reported as not saved; retry recognised its own write; one revision, no duplicate, no conflict |
| A6 | Browser closed with a pending save, reopened | PASS. Server had the old records; next visit restored the edit and saved it |
| C1 | Two devices, stale one edits | PASS. Dialog opened; **nothing written by the stale tab**; status "Saving paused"; its version downloadable |
| C2 | "Decide later" | PASS. Banner; further edits still not written |
| C3 | Keep the saved version | PASS. Other device's data shown, account untouched by the choice, saving resumes |
| C4 | Keep this page's version | PASS. Saved on top by explicit choice |
| C5 | Idle tab regains focus | PASS. Picks up the newer records |
| R1 (x2) | Unsaved edit kept on a device, account changed elsewhere, next visit | PASS for both choices. Dialog shown, no writes while open, no "later"; each choice does what it says; device copy removed afterwards |
| S1 | Permission lost while editing | PASS. Status "Sign in again to save", banner, edit kept on device, no endless retry |
| S2 | Session ended by the server, sign in again | PASS. Sign-in screen says what was kept; edit restored and saved |
| S3 | Sign out with unsaved changes, student agrees | PASS. Nothing left on the device; edit does not come back |
| M1 | Guest to new account | PASS. Records moved; fingerprint stored; device copy removed after confirmation |
| M2 | Move confirmed, device copy not removed (simulated crash) | PASS. No second copy, device copy removed, student told |
| M3 | Guest to an account that has records | PASS. Account untouched, device copy kept |
| U1 | Saved records unreadable | PASS. Banner; **nothing written over them** |
| G1 to G6 | Guest flows (save, invalid input, cross-tab, export, remove) | PASS. Existing guest functionality intact |
| D1 to D3 | Export, wrong-password deletion, real deletion | PASS. Export has no password or email; wrong password deletes nothing; deletion removes records and sign-in, nothing written back |

Not simulated: expired token that Firebase refreshes silently (only the failing path), a device clock that is wrong, storage full while keeping a draft (unit test only).

## Bug found by this testing
`closeModal is not defined` after account deletion: the modal helper is private to the deadlines script. Fixed by exposing `window.dlCloseModal`; the suite fails on any page error, so it cannot return unnoticed.
