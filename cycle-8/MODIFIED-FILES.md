# Cycle 8 — Modified files

| File | Change |
|---|---|
| `index.html` | Quick Access duplicate removed; footer split; Reference Desk head moved out of its panel; CGPA summary moved to the top and ring removed; Deadline toolbar relabelled and restyled; link labels; icon titles; inline styles replaced with classes; dot spans removed. About 87 changed lines, including 4 cache-bust hashes |
| `styles.css` | One appended block, "Cycle 8 — interface consistency layer". No earlier rule was edited or removed. About 78 added lines, all using existing tokens |
| `app.js` | Roadmap add tile removed; button casing; 8 toast full stops; `aria-busy` on sign-in; `aria-pressed` and `type="button"` on view toggles. About 31 changed lines |
| `src/consistency.test.js` | New. 15 tests for the rules above |
| `cycle-8/` | New. This audit, reports, screenshots, test output |

Not modified: all other JS (`dashboard*.js`, `progress*.js`, `onboarding.js`, `focus-restore.js`, `brand-voice.js`, `src/*` calculation code), `package.json`, routes, Firebase config, existing tests.
