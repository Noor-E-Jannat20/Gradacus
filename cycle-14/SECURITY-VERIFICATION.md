# Security verification report (Cycle 14, §1)

**Status: NOT VERIFIED. The Firestore emulator tests and the real-Firebase staging tests have not been executed.**

## What was attempted
`npm run test:rules` was run in the build sandbox. Result: the emulator could not start. `firebase-tools` downloads the Firestore emulator
JAR from `storage.googleapis.com`, and that host is blocked by the sandbox network allow-list. Java 21 was present. No test ran.
This is the same blocker recorded in Cycle 9. Nothing in this section may be read as a pass.

What I did **not** do: I did not substitute the code-inspection script (`rules-test/firestore.rules.check.mjs` is the emulator suite; there is no other
evaluator), I did not write a home-made rules interpreter, and I did not use the Cycle 9 fake Firebase as evidence about rules. The fake enforces a
few checks for UI testing; it is not Firestore.

## Coverage map: requirement -> existing emulator test (written, never run)
| Required check | Test(s) in `rules-test/firestore.rules.check.mjs` |
|---|---|
| Owner-only access | "signed-out visitors can neither read nor write"; "the owner can read it"; "nobody can list accounts"; "any other path is closed" |
| Account isolation | "another signed-in user cannot read, write or delete it" |
| Revision enforcement | "must start at revision 1"; "cannot start at any other revision"; "n+1 over n succeeds"; "repeats the stored revision is refused"; "skips or lowers the revision is refused"; "older app version that writes without a revision cannot overwrite"; legacy-document first save; reminder-index-only first save |
| Unknown fields / invalid data | "rejects unknown fields on create and on update"; "rejects wrongly typed metadata"; "reminder bookkeeping is closed to every client" |
| Document size | "rejects records that are not a string, are empty, or are too large" |
| Deletion permissions | "the owner can delete their own records document, and nobody else can" |
| Adoption marker | "accepts the reminder index and the adoption marker" |

19 tests. Reading the list against the rules, every requirement above has at least one test. Whether they pass is unknown.

## Cycle 14 changes and the rules
The guest-to-account import writes the same `data` string through the normal save queue. It adds **no field and no collection**, so the rules are unchanged
and no new emulator test is required. The one rules-relevant risk is document size: an import can enlarge `data`. The size limit is enforced by the existing
rule (covered by the "too large" test, which has not been run). The import flow was browser-tested for an offline save (it stays on "Saving…" and completes later);
it was **not** tested against a server refusal, because the fake Firebase is not the real rules. Staging step 5 and 9 cover it.

## Still open (carry into release)
1. Run `npm run test:rules` on a machine with normal internet access (Java 11+). Record the output in this folder. Any failure blocks the rules deploy.
2. Run `STAGING-RUNBOOK.md` against a staging Firebase project with the **real SDK**.
3. Cycle 9 finding that remains open until (1) passes: revision enforcement and unknown-field rejection are only as good as the untested rules text.
4. Cycle 9 recommendation, still not done: hosting headers (CSP, frame and referrer policy) are not defined in `firebase.json` (the site is hosted on Cloudflare Pages; set them there).
5. Keep the order: **hosting first, then rules.**
