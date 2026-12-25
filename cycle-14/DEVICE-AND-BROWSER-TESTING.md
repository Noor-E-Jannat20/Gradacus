# Real-device, cross-browser and screen-reader testing (Cycle 14, §6)

## Status: NOT PERFORMED
No physical device, no Firefox, no Safari/WebKit and no screen reader was available to the build environment. **Nothing in this file is a test result**
except the emulation row below, which is labelled as emulation.

| Target | Status |
|---|---|
| Android phone | **Not tested** (no device) |
| iPhone | **Not tested** (no device) |
| Tablet browser | **Not tested** (no device) |
| Desktop Chrome | **Not tested as a real browser.** Headless Chromium via Playwright was used (below) |
| Desktop Firefox | **Not tested.** The Playwright Firefox build is not installed in the sandbox |
| Desktop Safari / WebKit | **Not tested.** WebKit not installed; no macOS |
| NVDA / VoiceOver / TalkBack | **Not tested** |

## What *was* run (emulation, clearly not a device)
Headless Chromium (Playwright), viewport sizes 320, 390, 768, 820, 1024, 1366 px, touch not emulated except via viewport size:
Cycle 9 (77 checks), Cycle 11 (47, patched copy), Cycle 12 (56, updated copy), Cycle 13 (98) and the migration suite (47), and the computed-style comparison in 24 states.
These cover guest mode, account mode on a fake Firebase, record editing, dashboard customisation, planning, scenarios, recognition, focus restoration and sync behaviour as far as an emulated engine can.
They say nothing about Firefox/Safari rendering, mobile browser chrome and keyboards, touch behaviour, performance on real hardware, or how assistive technology reads the pages.

## Things the Chromium run cannot show and which deserve attention on real browsers
1. `:has()` is used for focus rings on settings and import rows (Safari ≥ 15.4, Firefox ≥ 121). Older browsers lose the ring, not the function.
2. `dvh`/`env(safe-area-inset-*)` on iOS Safari (bottom navigation, dialogs near the home indicator).
3. `inset`, `clamp()`, `color-scheme` handling in older Android WebViews.
4. Service worker and install behaviour (PWA) on iOS.
5. The 44 px touch targets and sticky dialog footers with the on-screen keyboard open.
6. Dialog focus return when closing with the Android back gesture.

## Manual test script (about 45 minutes per device)
Record device, OS, browser version, date, tester and result per row. Run with a guest first, then an account.
| # | Area | Steps | Expected |
|---|---|---|---|
| 1 | Authentication | Sign up, sign out, sign in, wrong password, reset password | Clear messages, no crash, records appear after sign-in |
| 2 | Guest | Use without an account; add courses; reload | Records persist; "saved on this device" wording |
| 3 | Record editing | Add, edit, delete, retake a course | CGPA updates; no layout break |
| 4 | CGPA | Compare against a hand-calculated CGPA for 5 courses incl. a retake | Matches |
| 5 | Dashboard customisation | Settings → Dashboard: hide a section, reorder, arrangement shortcuts, Restore | Immediate; persists after reload; one section always remains |
| 6 | Semester planning | Plan a semester; move a course before its prerequisite | Refused with reason |
| 7 | Scenario exploration | Run "leave out" and "move"; confirm saved roadmap unchanged | Hypothetical label; nothing saved |
| 8 | Progress recognition | Toggle off/on in Settings | Section hides/shows; wording calm |
| 9 | Dialog focus | Open Settings, Esc; open the import dialog, close with ✕ | Focus returns to the control that opened it |
| 10 | Sync | Change on device A, open device B | B shows A's change; stale save never overwrites |
| 11 | Import from device | Account with records + a guest copy on the device; sign in | Dialog opens once; Review/Confirm/Saved; device copy intact |
| 12 | Offline | Airplane mode during a save | "Saving…" then completes when back online |
| 13 | Rotation / zoom | 200% zoom, landscape | No horizontal scroll, no clipped controls |

## Screen-reader script (NVDA + Firefox/Chrome on Windows; VoiceOver + Safari on iOS/macOS; TalkBack + Chrome on Android)
| # | Check | Expect to hear |
|---|---|---|
| S1 | Landmarks and headings on the dashboard | Sensible heading order; hidden dashboard sections not read |
| S2 | Settings → Dashboard layout | Each section: "Show … checkbox", "Move … up, currently position N of 7" buttons; radio group "Dashboard order" |
| S3 | Move a section | Live announcement "… moved to position N of 7"; focus stays on the same button |
| S4 | Hide a section | "… is hidden from your Dashboard" |
| S5 | Import dialog | Dialog name, the summary table with column and row headers, the checkbox names (course code and its credits/grade), the "Saving…/Saved" status |
| S6 | Course table editing | Row and column context when editing a grade |
| S7 | Error and toast messages | Announced politely, not stolen focus |
| S8 | Roadmap | Prerequisite chips read as "needs …"; "No prerequisites listed" vs "No prerequisites (department catalogue)" are distinguishable |

Automated accessibility checks that *were* run are structural only (roles, names, labels, 44 px targets, focus restoration, contrast arithmetic). They are not a substitute for these.
