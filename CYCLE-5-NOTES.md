# Reliability and data integrity (Cycle 5)

Builds on Cycles 1-4. No new collection, no Firestore rule change, no schema change, no change to any calculation.

## Files
| File | Change |
|---|---|
| `persistence-core.js` (new) | Pure logic, tested in `src/persistence-core.test.js`: classifying the saved account document, the guest-transfer decision, the save queue, request timeout, keeping unreadable device records, and `nextReminderAt` (moved out of `app.js` so it can be tested). Loaded before `app.js`. |
| `app.js` | Saving, loading, guest transfer and sign-out rewired to the module (see below). |
| `brand-voice.js` | New save/transfer wording (`Voice.SAVE.*`). Claims about server contents are still avoided. |
| `functions/check-deps.js` (new) | Reminder-service preflight: `node functions/check-deps.js [--env]`. Tested in `src/reminder-setup.test.js`. |
| `functions/package.json` (new) | Declares `firebase-admin` and `nodemailer`, and `"type": "commonjs"` (see finding 3). Keep your own if you already have one. |
| `functions/run-reminders.js` | Log privacy and quota flush only (finding 3). |

## What was wrong, and what changed
Each "before" result below was reproduced by running the v9 `app.js` against a fake Firebase with a shared in-memory server.

**1. Guest-to-account migration**
- Before: the device copy was deleted immediately, while the cloud save was debounced. If that save failed (or the tab closed first), the records existed only in memory and were lost on reload. The toast said "added to your account" before anything was saved.
- Now: the device copy is removed only after the server confirms the save that contains those records. Until then the toast says they are being added; on failure it says they are still on this device and the save is retried. Reloading mid-failure re-adopts them automatically.
- Existing account + records on this device: nothing is merged or overwritten (as before), but the student is now told, and the device copy stays.
- Adopted records are brought to the current shape (`normalizeLoadedState`, the same step cloud records get).

**2. Cloud-save confirmation**
- Before: "All changes saved" was shown on entering the app (even while the adoption save was still running). A write made offline never answered, so the status stayed on "Saving changes..." for ever; a failed save was not retried until the next edit; two overlapping saves could report each other's result.
- Now: one queue, one write at a time, in order. "All changes saved" appears only when the server acknowledged the newest state. No answer within 12 s -> "Waiting to save" (changes kept, not re-sent in a pile; delivered when the connection returns). Rejection -> "Couldn't save changes" and automatic retry (2, 5, 15, 30, 60 s; immediately on the browser's `online` event). One message per run of failures. Closing the tab with unconfirmed changes asks first. Signing out with unconfirmed changes asks first (cancel keeps the session).

**3. Reminder service dependencies** (could not be fully verified, see Open items)
- The archive does **not** contain `functions/lib/process.js`, `functions/lib/quota.js`, `functions/package.json` or `.github/workflows/reminders.yml`. `run-reminders.js` requires the first two.
- The project root is `"type": "module"`; without a `functions/package.json` marking that folder CommonJS, `node functions/run-reminders.js` stops at once (`require is not defined`). The added `functions/package.json` fixes that; `npm install` in `functions/` resolves both libraries.
- `functions/check-deps.js` reports exactly this (run it now: 2 blocking problems, the two missing `lib` files). With `--env` it also checks the secrets the workflow provides (valid service-account JSON for project `gradacus-fd082`, SMTP settings, time zone, numbers) and never prints a secret.
- The app's side of the contract (`nextReminderAt`) is tested: earliest pending reminder, removed when emails are off, nothing for completed/overdue items, 45-minute grace. It was verified end to end in the browser harness (written with the save, deleted when email reminders are turned off).
- `run-reminders.js`: the first-pass diagnostic printed every account's e-mail address and deadline titles to the Actions log, which is public for a public repository (the setup guide recommends one). It now prints counts only unless `DIAGNOSTIC_VERBOSE=1`. The e-mail counter is now saved even if a run ends with an error.
- `firebase.json` still declares a `functions` codebase that has no `index.js`. `firebase deploy` without `--only firestore:rules` would try to deploy it (needs the paid plan). The setup guide's command is unaffected; left as is.

**4. Failed network requests**
- Load that never answers: now gives up after 20 s and shows the Retry banner (before: "Syncing..." for ever).
- Load that fails: banner, no saves (unchanged, now tested). Retry loads and re-enables saving.
- Sign-in/sign-up/reset failures already had specific messages; the code-less case (Firebase scripts blocked) keeps "couldn't reach the sign-in service" and guest mode.
- Not changed: sign-in requests themselves have no custom timeout (Firebase's own applies).

**5. Protecting existing records**
- A saved account document this version cannot read (broken, or valid JSON without a course list) was treated as a brand-new account, and the next save overwrote it. Now it blocks saving, shows a banner saying why, and is never written. (v9: overwritten.)
- A save queued for one account could be written with another state: signing out elsewhere replaced the state with an empty one and the pending save then wrote that empty state to the account (v9: 0 courses left). Saves are now bound to the account whose records were loaded, and the queue is cleared on sign-out/switch.
- Unreadable records on this device are copied to `gradacus-guest-state.unreadable` before anything can replace them (once; the first copy is never overwritten), and the student is told.

## Testing
- `npm test`: 221 tests pass (163 existing + 58 new).
- Browser-style scenarios (real app scripts in jsdom, fake Firebase, timers 100x faster): 28 checks on this version pass. The same checks on v9 fail in S3 (no notice), S4a (unreadable record overwritten) and S7 (account wiped). Scenarios: slow save, failing save then reload, existing account + device records, unreadable and broken cloud records, load failing/hanging/retrying, sign-out and account switch with a save pending, offline and back online, sign-out with unsaved changes, unreadable device records, reminder index.
- Production build succeeds and includes `persistence-core.js`.

## Open items / not verified
- **Live Firebase** was never contacted. The harness is a fake; real Firestore error codes, real offline behaviour and real rule enforcement are untested. The "no answer = offline" logic relies on this app not enabling Firestore offline persistence (it does not).
- **Reminder service cannot run from this archive** until `functions/lib/` (and the workflow) are restored from your repository. Nothing here recreates that logic. Email delivery, exactly-once claims and the daily cap were not exercised.
- **Two tabs/devices editing one account**: still last write wins (whole state is one document). Detecting that needs a revision check and a conflict screen; recommended for a later cycle, not started.
- Old local-only `window.confirm` is used for the sign-out prompt (plain, accessible, not styled).
- Mobile/desktop appearance of the new messages was not checked in a real browser.
- A guest copy is still adopted by the next new account created on the same browser (existing behaviour); on a shared computer that could move one person's records into another's account.
