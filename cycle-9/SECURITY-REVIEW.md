# Security review findings (Cycle 9)

Scope: Firestore rules, client code, logging, secrets, account deletion and export. Not a penetration test. **The new rules could not be executed here** (see finding 1).

| # | Finding | Severity | Status |
|---|---|---|---|
| 1 | **Rules unverified by execution.** The Firestore emulator jar cannot be downloaded in the build sandbox (`storage.googleapis.com` blocked). `firestore.rules` was reviewed by hand and 19 emulator tests were written (`rules-test/firestore.rules.check.mjs`), but **none has been run**. | High until run | Open. Run `npm run test:rules` (needs Java 11+ and network) before deploying |
| 2 | Old rules let the owner write any shape and size, and had no revision rule: a stale or modified client could overwrite the account. | Medium | Fixed in rules: `rev == stored + 1`, known fields only, types, 900,000-character cap, no `list`, everything outside `users/{uid}` closed |
| 3 | **Deploy order.** An old cached app (no `rev`) is refused by the new rules. Its saves show as a failure ("sign in again" wording) until the page updates. | Medium | Deploy hosting first, let the service worker update (`autoUpdate`), then deploy rules. Existing documents without `rev` are accepted as revision 0 |
| 4 | Cross-account access. Rules compare `request.auth.uid` to the path uid for get, create, update and delete. The client also refuses to write unless `stateOwnerUid` equals the signed-in uid, and queued writes are cancelled on sign-out or account switch (tested). | Low | Verified in unit and browser tests; rules half is in finding 1 |
| 5 | Firebase web API key and project ids appear in `app.js` and `index.html`-loaded code. These are public identifiers by design, not credentials. Protection comes from the rules and, recommended, from restricting the key to the site's domains in Google Cloud Console and enabling App Check. | Info | Documented; console settings are outside this repository |
| 6 | No service account or SMTP secret is in the project. The runner reads them from environment variables, and `.gitignore` excludes key files. | Info | OK |
| 7 | Logging. Client logs previously included whole Firebase error objects and JSON parse errors (V8 quotes a piece of the data). Now only error codes or names are logged; record repairs log counts only; invalid-record reports contain areas and codes, never grades, codes or dates (unit-tested). The runner hides e-mail addresses by default but prints user ids in its diagnostic. | Low | Client fixed. Runner left as is: ids are pseudonymous, but the Actions log of a public repository is public |
| 8 | Unencrypted copies in browser storage: guest records, and an unconfirmed-changes copy (`gradacus-pending:<uid>`) while a save is unconfirmed. On a shared computer the next person can read them. | Medium | Mitigated: the copy exists only while unsaved, is removed on confirmation, on explicit sign-out and on choosing the saved version. Sign-in is session-only. Not removable when a session is lost with unconfirmed changes, by design (it is what makes recovery possible). Stated in the settings text |
| 9 | Account deletion. Added: password re-entry, records deleted first, then the sign-in; nothing is written back in between. If only the sign-in removal fails, the student is signed out and told what to do. | Info | Implemented and tested. **Limitation:** `users/{uid}/reminderLog/*` entries are not deletable by the client (closed by rule) and remain until the runner removes them; the runner's `lib/` folder was not in the supplied project, so it could not be changed or reviewed |
| 10 | Data export. A client-side JSON file of the signed-in or guest records. It contains no password and no e-mail address. | Info | Implemented and tested |
| 11 | Injection into the page. New dialogs build HTML only from fixed wording, numbers, and dates passed through the existing escape helper; the check list escapes course codes. A full XSS audit of older screens was not part of this cycle. | Low | OK for new code |
| 12 | `firebase.json` defines no hosting headers (CSP, frame and referrer policy). | Low | Not changed; recommended |
| 13 | Password minimum is 6 (the Firebase default). | Low | Not changed; consider raising |

## What the rules now allow

```
users/{uid}   get: owner      list: nobody
              create: owner, rev == 1, known fields, typed, data 1..900000 chars
              update: owner, rev == stored rev (0 if absent) + 1, only the known fields change
              delete: owner
users/{uid}/reminderLog/*   nobody (runner uses the Admin SDK)
everything else             nobody
```
