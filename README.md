# Gradacus

A calm academic workspace for BRAC University students: a CGPA calculator, a degree roadmap, a deadline tracker and a reference
desk, with optional sign-in so records follow the student between devices. It is a **planning aid**, not an official record:
the curriculum data is a snapshot compiled from public BRACU pages, and students are told to confirm with advising.

Plain HTML, CSS and JavaScript (classic `<script>` files, no framework), built and served with Vite. Firebase Auth and Firestore
store account records; guests keep everything in the browser's localStorage.

## Quick start
```bash
npm ci            # install (Node 18+ recommended)
npm run dev       # local dev server (Vite), http://localhost:5173
npm test          # unit tests (Vitest, 780+ tests, no network needed)
npm run build     # production build into dist/
npm run preview   # serve dist/ locally
```

## Commands
| Command | What it does |
|---|---|
| `npm run dev` / `build` / `preview` | Vite dev server, production build (with PWA service worker), preview of the build |
| `npm test` | All unit tests in `src/*.test.js` |
| `npm run test:rules` | Firestore security-rules tests in the **Firebase emulator** (needs Java 11+ and internet access for the emulator download) |
| `npm run bust` | Regenerates `curriculum-data.js` from `src/data/curriculum.json` and refreshes the `?v=` cache-busting hashes in `index.html` |
| `node scripts/build-curriculum.mjs` | Only regenerate `curriculum-data.js` |
| `node scripts/css-audit.mjs` | Read-only CSS report (size, `!important`, duplicate selectors) |
| `node scripts/css-dead-decls.mjs [--list]` | Lists CSS declarations that can never apply (see `cycle-14/TECH-DEBT-REPORT.md`) |

Always run `npm run bust` after editing `src/data/curriculum.json` or any script/style file that `index.html` references, then
commit the regenerated files.

## Configuration
There are no environment variables. Firebase web configuration lives at the top of `app.js` (`firebaseConfig`). A Firebase web API
key identifies the project and is not a secret; access is controlled by Auth and by `firestore.rules`. To use your own Firebase
project, replace that object and the project id in `.firebaserc`.

## Firebase setup
1. Create a Firebase project; enable **Authentication → Email/Password**.
2. Create a **Firestore** database (production mode).
3. Authentication → Settings → **Authorized domains**: add every domain the app is served from (otherwise sign-in fails).
4. Install the CLI (`npm i -g firebase-tools`) and `firebase login`.

### Deploying the Firestore rules (order matters)
**Deploy the new site first, then the rules.** The rules require every save to carry a revision number. An old cached copy of the app does not
send one and would be refused.
```bash
# 1. publish the frontend (Cloudflare Pages: push to the connected branch; build `npm run build`, output `dist`)
# 2. wait for it to be live and for caches to turn over, then:
firebase deploy --only firestore:rules --project <your-project-id>
```
Rules summary (`firestore.rules`): one document per account at `users/{uid}`; only the owner may read, write or delete it; every write
must be exactly stored revision + 1; only the known fields are accepted, with type and size limits; no listing; every other path is closed.
**Run `npm run test:rules` and the staging runbook (`cycle-14/STAGING-RUNBOOK.md`) before deploying rule changes.**

### Reminder emails (optional)
Run by a scheduled GitHub Action (no Firebase paid plan needed). See `REMINDERS-NO-CARD-SETUP.md`.

## Architecture
Every feature is split into a **pure core** (no DOM, no storage, unit-tested, loadable in Node and the browser as a UMD file) and a thin
**view/DOM layer**. `app.js` is the shell (state, sign-in, saving, the CGPA calculator, the deadline tracker); it shares globals with the other
classic scripts, which load in the order listed in `index.html`.

| Area | Core (pure) | DOM layer |
|---|---|---|
| Persistence, save queue, guest transfer rules | `persistence-core.js` | `app.js` |
| Data integrity and repair | `integrity-core.js` | `app.js` |
| Dashboard | `dashboard-core.js` | `dashboard.js` |
| Preferences, dashboard layout | `preferences-core.js` | `preferences.js` |
| Guest-to-account import | `migration-core.js` | `migration.js` |
| Landing page and sign-in dialog | | `landing.js`, `landing.css`, `landing/` (images, fonts) |
| Degree roadmap | `plan-core.js` | `plan-view.js` |
| Scenario exploration | `scenario-core.js` | `scenario-view.js` |
| Insights | `insights-core.js` | `insights-view.js` |
| Profile and onboarding | `profile-core.js` | `onboarding.js` |
| Progress recognition | `progress-core.js` | `progress.js` |
| Wording | `brand-voice.js` | |
| Curriculum | `src/data/curriculum.json` → `curriculum-data.js` | |

Other files: `rubber-segment.js` (the animated main navigation), `focus-restore.js` (focus returns to where the student was after dialogs),
`firestore.rules`, `rules-test/` (emulator tests), `functions/` (reminder job), `public/` (icons), `cycle-N/` (reports, tests and screenshots per cycle).

**Data flow.** State is one object. Guests save it to localStorage. Signed-in accounts save it as a JSON string in `users/{uid}.data` through a save queue that
tracks a revision number, keeps an unconfirmed copy on the device until the server confirms, and refuses to overwrite a newer copy.
Academic calculations live only in `app.js` (CGPA) and `plan-core.js` / `scenario-core.js` (planning). Do not add a second implementation.

## Testing
- **Unit:** `npm test`.
- **Rules:** `npm run test:rules` (emulator). Not part of `npm test`.
- **Browser:** each `cycle-N/browser-tests/run.py` drives headless Chromium with Playwright against the served project (`python3 -m http.server 8767` in the project root first; Python 3, `pip install playwright`, `playwright install chromium`).
  `cycle-14/tools/style_snapshot.py` compares computed styles and pixels before and after CSS changes.
- **Manual:** real-device, cross-browser and screen-reader checklists are in `cycle-14/DEVICE-AND-BROWSER-TESTING.md`.

## Where to read next
`CYCLE-N-NOTES.md` for each cycle's decisions; `cycle-14/OUTSTANDING-LIMITATIONS.md` for the current list of known problems and what is still unverified;
`cycle-14/CURRICULUM-VERIFICATION.md` before changing curriculum data.

## Known limitations (short list; the full list is in `cycle-14/OUTSTANDING-LIMITATIONS.md`)
- The Firestore rules tests and a real-Firebase staging run have **not yet been executed** in a connected environment.
- No physical-device or screen-reader testing has been recorded.
- Curriculum data is partly verified against the department catalogue; the rest is unchecked and labelled as such.
- Moving records from a device into an account that already has records is manual and covers course history only.
- The stylesheet still carries cascade debt (about 700 `!important`); it is being reduced in small, verified steps.
