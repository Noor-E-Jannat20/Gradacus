# Known limitations (Cycle 13)
1. Testing was headless Chromium emulation (Playwright) only. **No physical device and no screen reader (NVDA, VoiceOver, TalkBack) was used.** Accessibility was checked by roles, names, labels, focus, keyboard and size assertions, not by listening.
2. Account mode was tested against the Cycle 9 fake Firebase, not real Firebase.
3. Prominence is expressed only through order and visibility. There is no separate "emphasis" setting.
4. Sections move one step at a time using buttons. There is no drag-and-drop (a deliberate accessibility choice).
5. The three arrangements are shortcuts. A custom order is shown as "custom" and is not named or saved separately.
6. Sections cannot be resized, and "Your Progress, Your Pace" cannot be reordered (it follows the recognition setting).
7. If two devices change the layout at the same time, the existing last-write-wins revision check decides.
8. No display options for CGPA or other calculated values were added, to avoid touching presentation of results.
9. Pre-existing: the Cycle 11 browser script crashes on one clipped screenshot in this environment (also on the untouched Cycle 12 archive). It was run as a patched copy outside the project: 47/47.
10. Cycle 10's browser scripts are not in the archive, so they were not re-run (its logic is covered by the unit suite).
11. Full-page screenshots show the fixed phone bottom navigation mid-page. This is a screenshot artefact.
12. Hidden sections are still rendered (just not displayed); this is cheap but means the data is computed.
