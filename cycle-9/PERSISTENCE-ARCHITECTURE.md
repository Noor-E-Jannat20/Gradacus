# Gradacus persistence architecture (Cycle 9)

Part 1 is the audit of what Cycle 8 actually did, written before anything was changed. Part 2 is what it does now. The existing architecture was kept: one `users/{uid}` document per account, one `localStorage` key for guests, one save queue.

## Part 1. What Cycle 8 did (audit)

**Which code is live.** `index.html` loads classic scripts (`app.js`, `persistence-core.js`, ...). The ES-module files `src/state.js`, `src/firebase.js` and `src/cgpa.js` are **not loaded** (`cgpa.js` imports a `planner.js` that does not exist). They contain an older save path with no confirmation. They were left in place and marked.

| Area | Cycle 8 behaviour |
|---|---|
| Guest data | `localStorage['gradacus-guest-state']`, rewritten on every `render()`. A failed write was reported. Unreadable data was copied to `...unreadable`. Two tabs overwrote each other silently. |
| Authentication | Firebase email and password, `Persistence.SESSION` (signed out when the tab closes). An ended session cleared the page and discarded unconfirmed edits without saying so. |
| Account data | One document `users/{uid}`: `data` (the whole state as a JSON string) and `nextReminderAt`. Written with `set(..., {merge:true})`. **No revision, no check of what was there.** |
| Save pipeline | A queue (`makeSaveQueue`) gave one write at a time, "saved" only after server acknowledgement, a 12 s "waiting" state and retries. Every `render()` called `saveState()`, so **every app open wrote to the server**. |
| Load | `classifyCloudDoc` (new, ok or unreadable). Unreadable blocked all saving. |
| Guest to account | Adopt into a *new* account only; device copy removed after the server confirmed. If the account had records, the device copy was kept separate. A crash between "confirmed" and "device copy removed" left a second copy that was then treated as "different". |
| Recovery | Close prompt (`beforeunload`) only. No copy of unconfirmed edits survived a closed tab or an ended session. |
| Conflicts | **None.** Last writer won, silently, on whole-account granularity (two devices, two tabs). |
| Validation | None on write. Credits and previous CGPA took any text (`parseFloat("3abc")` = 3; a previous CGPA of 9 inflated the CGPA). A state whose `courses` was not an array could be saved and would then be classed *unreadable*. |
| Export / deletion | Neither existed. |
| Rules | Owner may read and write any shape and size under `users/{uid}`. |

## Part 2. Current data flow

```
 edit ─► saveState() ─► guest?  ─► writeGuest(): JSON → localStorage
                      │             · skipped if identical to the last write
                      │             · "Saved locally" only after setItem succeeded; a failure says so once
                      ▼
                    account ─► saveQueue.markDirty() ──500 ms──► getSnapshot()
                                  │  Integrity.checkWritable  (refuse shapes that would make the account unreadable)
                                  │  sig = json + reminder index
                                  ├─ sig == last server-confirmed sig ─► no write, "saved"
                                  ▼
                              keepDraft(): copy → localStorage['gradacus-pending:<uid>']   (this device only)
                                  ▼
                              db.runTransaction ─► commitWithRevision
                                  read stored rev
                                  rev == baseRev ─► write rev+1 ─► confirmed ─► baseRev = rev+1 ─► "All changes saved", draft removed
                                  rev != baseRev, same data ─► "already saved" (our own earlier write whose answer was lost)
                                  rev != baseRev, different data ─► CONFLICT: nothing written, queue paused, student chooses
```

### Account document `users/{uid}`

| Field | Meaning |
|---|---|
| `data` | the records, JSON string (unchanged, so the reminder runner is unaffected) |
| `rev` | integer, +1 on every confirmed write. Missing on old documents = 0 |
| `updatedAt`, `writerId`, `schemaVersion` | metadata. `writerId` is a random id per tab |
| `nextReminderAt` | reminder index (unchanged contract) |
| `adoptedGuestFp` | fingerprint of a device copy moved in, to recognise an interrupted move |

`firestore.rules` enforce `rev == stored rev + 1`, known fields only, types, and size. The server therefore refuses a stale write even from an old or modified client.

### Sync and conflict rules (predictable, documented)

1. **One writer at a time per tab, in order.** "Saved" appears only after a transaction commit is acknowledged.
2. **Optimistic concurrency on the whole account.** Every write names the revision it is based on.
3. **A conflict never resolves itself.** Saving pauses (status "Saving paused: review needed"). The dialog shows both versions (counts, and when the account copy was saved), lets the student download either, and offers *Keep the saved version* or *Keep this page's version*. The other version is discarded only on that explicit choice, after a warning. *Decide later* leaves a banner and keeps writes paused.
4. **No record-level merging.** Merging two whole-account snapshots cannot tell "deleted here" from "never seen here", so it would revive deleted records or duplicate edited ones. A deleted record therefore stays deleted unless the student explicitly keeps an older version, and no duplicate can be created by sync.
5. **Idle tabs catch up quietly.** On returning to the tab or coming back online, if there is nothing unsaved, the page fetches the server revision and shows a newer one with a notice. With unsaved changes nothing is fetched; the check at write time protects both sides.
6. **Identical data is never re-sent.** No write on app open, on render, or when an edit is reverted.
7. **Lost answers are safe.** If a commit lands but its answer is lost, the retry finds its own data already stored and succeeds without a second revision.

### Failure classes (`classifyWriteError`)

| Kind | Examples | Behaviour |
|---|---|---|
| network | unavailable, deadline-exceeded, aborted, timeout | status "Couldn't save changes" or "Waiting to save"; retry with backoff (2 s to 60 s) and at once on `online` |
| auth | permission-denied, unauthenticated, token expired | stop retrying; try one token refresh; then banner "Sign in again", draft kept |
| conflict | revision mismatch | pause and ask (above) |
| too-large / rejected | over 900 KB, invalid-argument | not retried; specific message; the earlier saved records are unchanged |

### Guest, sign-in and migration

- Guest records are shared by tabs; a change in another tab is shown here (not overwritten later).
- Sign in to a **new** account: records move in; the device copy is removed only after the server confirmed. The move is recorded (`adoptedGuestFp`).
- Sign in to an account **with records**: neither side is overwritten; the device copy stays.
- Interrupted move (confirmed, device copy not yet removed): next sign-in recognises the fingerprint and removes the device copy, with a notice and no second copy.
- A move that never reached the server: the device copy is still there and is moved again.

### Recovery of unconfirmed changes

`keepDraft` stores the latest unconfirmed copy **on this device**, per account, with the revision it was based on. It is written before each network attempt and on `pagehide`, `beforeunload`, tab hidden, conflict, auth failure and session end. It is removed when the server confirms, when the student signs out and agrees to discard, or when they choose the saved version. On the next sign-in (same account, same browser):

| Situation | Action |
|---|---|
| account already holds exactly these changes | draft discarded |
| account unchanged since the draft was made | restored, saved, student told |
| account changed since | conflict dialog (no "decide later"; writes held) |

Nothing is promised for changes that never reached this device's storage (for example, the browser was killed within the first 500 ms of an edit, or storage was full: the status then says the save failed).

### Integrity (`integrity-core.js`)

Read-only `inspectState` reports problems by area and code. `repairShape` makes only structural repairs: missing containers, exact duplicate ids dropped, same-id different records given a new id (nothing lost), duplicate course codes inside one semester, impossible preference values reset. It never deletes a course, grade, semester or deadline that has content. Invalid values stay in the record, are excluded from calculations, and are shown to the student on the CGPA tab. New input is validated at entry (credits 0 to 30, previous CGPA 0 to 4, previous credits 0 to 400) and an invalid value is never stored.
