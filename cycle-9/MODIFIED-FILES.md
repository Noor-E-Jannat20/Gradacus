# Cycle 9: modified and new files

| File | Change |
|---|---|
| `persistence-core.js` | Revision-checked write (`commitWithRevision`), `classifyWriteError`, kept-copy helpers and `planRecovery`, `fingerprint`, interrupted-move plan, queue: skip identical writes, pause on conflict or auth failure, `hold`, `resume`, `setBaseline` |
| `integrity-core.js` (new) | Validation, inspection, safe repair, write gate |
| `app.js` | Save pipeline on transactions; conflict dialog and banner; kept-copy save and recovery; session-end handling; remote-change check; guest write skipping and cross-tab refresh; interrupted-move recognition; input validation and the "check these values" notice; export; account and device-record removal; log hygiene |
| `brand-voice.js` | Wording for the new states (`Voice.SAVE.*`) |
| `index.html` | Sync banner, check-values area, integrity script, `max` on previous credits |
| `styles.css` | Cycle 9 layer: check-values notice, conflict dialog, data section |
| `firestore.rules` | Rewritten (revision rule, field and type checks, size cap, closed elsewhere) |
| `firebase.json`, `package.json`, `vite.config.js` | Emulator port, `test:rules` script and dev dependency, rules tests excluded from `npm test` (line endings in the two JSON files changed from CRLF to LF) |
| `rules-test/`, `vitest.rules.config.js` (new) | 19 emulator rules tests (not run here) |
| `src/integrity-core.test.js`, `src/sync-reliability.test.js` (new); `src/persistence-core.test.js` | 125 new tests; one existing test updated because an identical second snapshot now correctly needs no write |
| `src/state.js`, `src/firebase.js`, `src/cgpa.js` | Header comment only: not loaded |
| `cycle-9/` (new) | These reports, `browser-tests/` (suite plus fake Firebase), `test-results.txt`, `browser-click-through.txt` |
