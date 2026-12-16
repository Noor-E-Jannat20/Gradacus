# Personal profile and onboarding (Cycle 1)

## Where things live
| File | Role |
|---|---|
| `profile-core.js` | Pure logic: validation, who sees onboarding (`entryAction`), display helpers. No DOM, no storage. Unit-tested in `src/profile-core.test.js`. |
| `onboarding.js` | Welcome + three stages, profile editor (account menu > My profile), dashboard personalisation, the "invitation" for existing users. |
| `app.js` | Small hooks only: `gradacusProfile.prepare / enter / hide / refresh`, plus name/avatar/"My profile" in the account menu. |
| `styles.css` | Last block: onboarding, editor, dashboard. The compass/hourglass images are now shared CSS variables (`--art-compass`, `--art-hourglass`). |

`profile-core.js` and `onboarding.js` load **before** `app.js` on purpose, so the hooks exist before the sign-in listener can fire.

## Data model (no new database, no schema change)
- `state.profile = { preferredName, interests, gradYear, goals, onboarding: { status, updatedAt } }`
  stored inside the existing per-user state document (Firestore `users/{uid}`) or the guest localStorage copy.
- Degree program -> `state.program` (+ `state.planner.program`); current semester -> `state.planner.currentSemester`.
  These are the fields the app already uses, so the profile and the CGPA/roadmap pages can never disagree.
- `onboarding.status`: `pending` (welcome not finished) | `done` | `skipped` ("Explore Without Setting Up") | `dismissed` (existing user said "Not now").
- Privacy: Firestore rules already restrict `users/{uid}` to its owner; nothing here is shown to anyone else.

## Who sees what
| Situation | Result |
|---|---|
| Brand-new account / first-time guest | Welcome screen. `pending` is saved for accounts, so closing the tab resumes it. |
| Account or guest that already has data but no profile | Goes straight in. A dismissible invitation on the dashboard only. |
| Anyone with status `done` / `skipped` / `dismissed` | Never asked again. |
| Guest who creates an account | Their records (and profile) move across as before; no choice in the onboarding can alter existing records. |
| Cloud load failed | No onboarding, nothing is written (existing safeguard kept). |

Gradesheet import does not exist in the app, so Stage 2 offers the degree course list or a manual start (no uploads).
