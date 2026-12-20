# Cycle 13 audit (done before any code was changed)

Reviewed: Cycle 12 source, `preferences-core.js`, `preferences.js`, `dashboard.js`, `dashboard-core.js`, `profile-core.js`, the Settings dialog in `app.js`, persistence and the guest/account paths, and the Cycle 7–12 notes.

| Requested | Already exists? | Decision |
|---|---|---|
| Preferred display name | Yes: profile editor (`profile.preferredName`) | Reuse. Settings now shows the name and opens the profile editor. No second field. |
| Greeting preference | Yes: warm / simple | Keep unchanged |
| Density (compact / comfortable) | Yes: `prefs.density`, applies app-wide | Keep unchanged |
| Reduced motion | Yes: `prefs.motion` (follows the device by default) | Keep unchanged |
| Text size | Yes | Keep unchanged |
| Date and time presentation | Yes: `dateFormat`, `timeFormat` | Keep unchanged |
| Notification preferences | Yes: in-app reminder window, email reminders | Keep unchanged |
| Progress recognition on/off | Yes: `prefs.recognition` | Keep. It remains the only control for "Your Progress, Your Pace". |
| Reset to defaults | Yes (two-step) | Keep. It now also clears the dashboard layout. |
| Persistence (guest and account) | Yes: `state.prefs`, sanitised on read, saved with the rest of the state | Extended with one sparse key. No new store. |
| Show / hide dashboard sections | **No** | Built |
| Reorder dashboard sections | **No** | Built |
| "Which academic information is most prominent" | No | Met through order, via three arrangement shortcuts |
| Restore default arrangement | No | Built |
| Grouped, explained settings with preview | Partly (flat list) | Grouped under four headings; layout preview added |

Not built, on purpose: colour themes, fonts, section resizing, a second name field, a second recognition switch, any new storage or Firestore field.
