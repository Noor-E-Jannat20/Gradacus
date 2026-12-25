# Staging runbook: real Firebase SDK (to be executed by the release owner)

Not executed in Cycle 14 (no Firebase project or network access was available to the build environment).
Use a separate Firebase project, never production. Record date, build, and result for each step in a copy of this file.

## Setup
1. Create project `gradacus-staging`; enable Email/Password auth; create Firestore (production mode).
2. Put the staging `firebaseConfig` in a **local, uncommitted** copy of `app.js`; `npm run build`; serve `dist/` on an authorised domain (add it in Authentication → Authorized domains).
3. `firebase deploy --only firestore:rules --project gradacus-staging` (staging only; for production deploy hosting first).
4. `npm run test:rules` locally and attach the output.

## Checks (two accounts A and B, two browsers or devices)
| # | Step | Expected |
|---|---|---|
| 1 | Sign up A; add 3 courses; wait for "saved" | Console: document `users/<A>` exists with `rev` 1 then incrementing |
| 2 | In the browser console as A, try to read `users/<B>` (`firebase.firestore().doc('users/<B>').get()`) | permission-denied |
| 3 | As A, try to write an extra field (`set({data:'x',rev:N+1,extra:1})`) | permission-denied |
| 4 | As A, write with a stale `rev` (repeat the stored one) | permission-denied |
| 5 | As A, write `data` larger than the rule limit | permission-denied |
| 6 | Sign out; try to read `users/<A>` | permission-denied |
| 7 | A on device 1 and 2: change on 1, then change on 2 without refreshing | Device 2 shows the "newer copy" handling, no silent overwrite |
| 8 | Account deletion (Settings) | document removed; sign-in no longer finds records |
| 9 | Guest-to-account import: with a device copy and an account with different records, sign in, review, import | Account document updated once; `rev` +1 per save; device copy untouched until removal is confirmed |
| 10 | Go offline during an import, close the tab, reopen online and sign in | Unconfirmed copy restored; saved once; no duplicate courses |
| 11 | Old cached app (load the previous build, keep the tab open), deploy the new rules, then save in the old tab | Save refused with the "update the page" wording; after refresh it saves |
| 12 | Check the Firebase console usage after 15 minutes of use | No spike in reads/writes; no unexpected collections |
