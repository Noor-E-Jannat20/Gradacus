# Test report (all of these were executed)
| Suite | Result | Evidence |
|---|---|---|
| Unit (vitest), full project | 733 / 733 (682 existing + 51 new in `src/dashboard-layout.test.js`) | `test-results.txt` |
| Cycle 13 browser (headless Chromium): defaults, Settings UI, mouse and keyboard, reload persistence, reset, invalid stored data, six viewport widths, account sync via fake Firebase | 98 / 98 | `browser-tests/output.txt` |
| Cycle 9 browser regression (account, sync) | 77 / 77 | `regression-cycle9-browser.txt` |
| Cycle 11 browser regression | 47 / 47 (patched copy, see limitation 9) | `regression-cycle11-browser.txt` |
| Cycle 12 browser regression | 56 / 56 | `regression-cycle12-browser.txt` |
| Production build (`npm run build`) | Succeeded | `build-results.txt` |
| Contrast of new text pairs | All meet AA | `contrast-check.txt` |

Console/page errors were asserted to be zero in every Cycle 13 browser scenario. The browser suite was run against the source, not against the built `dist/`. Physical-device testing: none.

Bugs found by these tests and fixed: `resolve()` leaked the new key; the Restore button was 30 px instead of 44 px; "Change display name" left Settings open (fixed by using the existing `dlCloseModal`).
