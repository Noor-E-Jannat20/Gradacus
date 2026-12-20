# Settings reference (Cycle 13)

Settings → "Your Gradacus Experience". Everything below is stored in one object, `state.prefs`, and only values that differ from the default are stored. Guests: saved on the device with the guest record. Signed-in accounts: saved in the account document and synced like the rest of the record. New accounts and new guests start with no stored preferences, which means the defaults.

## Greeting
- **Display name**: shown here, changed in the profile editor ("Change display name").
- **Greeting style**: Warm and Conversational (default) or Simple and Professional.

## Dashboard
- **Order**: Balanced (default), Results first, Planning first. These are shortcuts that only write the order.
- **Sections**: seven can be shown/hidden and moved up/down: Cumulative CGPA, Academic progress, Credit summary, Current semester, Upcoming deadlines, Grade overview, Quick access.
- **Always present**: the greeting and its notices (for example overdue deadlines), the profile invitation, Settings and account/sync status. "Your Progress, Your Pace" is controlled only by the recognition setting below.
- **At least one section** always stays visible.
- **Layout rules**: full-width sections (CGPA, progress, credit summary) take a row. Two neighbouring half-width sections sit side by side; a half-width section without a neighbour widens to a full row. On screens up to 820 px everything stacks.
- **Preview**: a small diagram of the rows follows every change. The real dashboard behind the dialog updates at the same time.
- **Restore default arrangement**: clears only the layout. Hiding a section never changes academic records.
- A "Customise this page" link on the dashboard opens this dialog and says how many sections are hidden.

## Comfort and display
Information density (comfortable default / compact), text size, reduced motion (follows the device unless set), date format, time format.

## Reminders and recognition
In-app reminder window, email reminders (accounts), progress recognition on/off.

## Reset
"Reset preferences to defaults" (asks to confirm) clears all of the above, including the layout. It never touches courses, grades, plans or deadlines.

## Stored shape
```
state.prefs = { density?, textSize?, motion?, greeting?, dateFormat?, timeFormat?, inAppDays?, recognition?,
                dashboard?: { order?: [section ids], hidden?: [section ids] } }
```
Invalid or unknown values are dropped when read, missing sections are appended, and "all hidden" is ignored.
