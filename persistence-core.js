/* ======================================================================
   Gradacus: saving and data-integrity rules, pure logic (Cycle 5).

   No DOM, no Firebase, no storage in this file. It is loaded as a classic <script> (window.GradacusPersistence)
   and imported by the unit tests (src/persistence-core.test.js). app.js supplies the real Firestore write,
   the real clock and the real localStorage.

   What lives here
     - classifyCloudDoc   : is the saved account document new, readable, or something we must not overwrite?
     - planGuestTransfer  : what to do with records saved on this device when someone signs in
     - makeSaveQueue      : one ordered save at a time, "saved" only after the server confirmed it,
                            a visible "waiting" state when no confirmation arrives, automatic retry
     - withTimeout        : so a request that never answers cannot leave the page waiting for ever
     - preserveUnreadable : keep a copy of device records we cannot read before anything can overwrite them
     - nextReminderAt     : the reminder index written with every save (the contract with functions/run-reminders.js)
   ====================================================================== */
(function (root) {
  'use strict';

  /* ---------- the saved account document ---------- */

  const CLOUD = { NEW: 'new', OK: 'ok', UNREADABLE: 'unreadable' };

  // exists: did the document exist; raw: its `data` field (a JSON string in this app).
  //  new         -> no document, or a document that holds no records yet (e.g. only the reminder index): safe to start fresh
  //  ok          -> records we can read
  //  unreadable  -> something is saved but this version cannot read it. NEVER treat as new: a save would overwrite it.
  function classifyCloudDoc(exists, raw) {
    if (!exists || raw === undefined || raw === null || raw === '') return { kind: CLOUD.NEW, state: null };
    let parsed;
    try { parsed = typeof raw === 'string' ? JSON.parse(raw) : raw; }
    catch (_) { return { kind: CLOUD.UNREADABLE, state: null }; }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Array.isArray(parsed.courses)) return { kind: CLOUD.OK, state: parsed };
    return { kind: CLOUD.UNREADABLE, state: null };
  }

  /* ---------- records saved on this device (guest copy) ---------- */

  // Real work, as the app has always defined it (a default course list with no grades is not work).
  function guestHasWork(g) {
    return !!g && typeof g === 'object' && (
      (g.courses || []).length > 0 ||
      !!(g.planner && (g.planner.semesters || []).some(x => x && x.codes && x.codes.length)) ||
      ((g.deadlines && g.deadlines.items) || []).length > 0 ||
      String(g.priorCgpa == null ? '' : g.priorCgpa) !== '' ||
      String(g.priorCredits == null ? '' : g.priorCredits) !== ''
    );
  }

  // cloudKind: result of classifyCloudDoc for the account that just signed in.
  //  'adopt'         brand-new account and records on this device -> move them in (device copy removed only after the server confirms)
  //  'keep-separate' the account already has records -> neither side is overwritten; the device copy stays where it is
  //  'none'          nothing to transfer, or the load failed
  function planGuestTransfer(o) {
    const x = o || {};
    if (!x.hasWork) return 'none';
    if (x.cloudKind === CLOUD.NEW) return 'adopt';
    if (x.cloudKind === CLOUD.OK) return 'keep-separate';
    return 'none';
  }

  // storage: { getItem, setItem }. Keeps the first unreadable value under key + '.unreadable' so it can be recovered later.
  function preserveUnreadable(storage, key, raw) {
    if (!storage || raw == null || raw === '') return false;
    const copy = key + '.unreadable';
    try {
      if (storage.getItem(copy) !== null) return false;     // never replace an earlier copy
      storage.setItem(copy, raw);
      return true;
    } catch (_) { return false; }
  }

  /* ---------- requests that never answer ---------- */

  function withTimeout(promise, ms, setTimer, clearTimer) {
    const st = setTimer || setTimeout, ct = clearTimer || clearTimeout;
    return new Promise((resolve, reject) => {
      const t = st(() => reject(Object.assign(new Error('Request timed out'), { code: 'gradacus/timeout' })), ms);
      Promise.resolve(promise).then(
        v => { ct(t); resolve(v); },
        e => { ct(t); reject(e); }
      );
    });
  }

  /* ---------- the save queue ---------- */

  const RETRY_STEPS_MS = [2000, 5000, 15000, 30000, 60000];
  const backoffMs = attempt => RETRY_STEPS_MS[Math.min(Math.max(attempt, 1), RETRY_STEPS_MS.length) - 1];

  // deps:
  //   getSnapshot() -> { uid, json, ... } | null     read at write time; null = nothing may be written (signed out, other account, not loaded)
  //   write(snapshot) -> Promise                     resolves only when the server confirmed the write
  //   onStatus(status, info)                         status: 'idle' | 'saving' | 'saved' | 'waiting' | 'failed'
  //   isOnline() -> boolean                          optional
  //   setTimer / clearTimer                          optional (tests)
  //   debounceMs (500), ackTimeoutMs (12000)
  function makeSaveQueue(deps) {
    const d = deps || {};
    const st = d.setTimer || setTimeout, ct = d.clearTimer || clearTimeout;
    const debounceMs = d.debounceMs == null ? 500 : d.debounceMs;
    const ackMs = d.ackTimeoutMs == null ? 12000 : d.ackTimeoutMs;
    const isOnline = d.isOnline || (() => true);
    const emitStatus = d.onStatus || (() => {});

    let dirty = 0, saved = 0, epoch = 0, attempt = 0, outstanding = 0;   // outstanding: newest version sent and not yet answered
    let status = 'idle', running = null, debounceT = null, retryT = null;
    const savedListeners = new Set();

    function emit(s, info) { status = s; try { emitStatus(s, info); } catch (_) { /* a status listener must never break saving */ } }
    function clearDebounce() { if (debounceT !== null) { ct(debounceT); debounceT = null; } }
    function clearRetry() { if (retryT !== null) { ct(retryT); retryT = null; } }
    function schedule(ms) { clearDebounce(); debounceT = st(() => { debounceT = null; flush(); }, ms); }

    function scheduleRetry() {
      clearRetry();
      retryT = st(() => { retryT = null; if (dirty > saved && isOnline()) flush(); }, backoffMs(attempt));
    }

    function settleOk(target, myEpoch) {
      if (myEpoch !== epoch) return;                        // signed out / switched account since: ignore this late answer
      saved = Math.max(saved, target);
      if (outstanding <= saved) outstanding = 0;
      attempt = 0; clearRetry();
      savedListeners.forEach(fn => { try { fn(saved); } catch (_) { /* ignore */ } });
      if (saved >= dirty) emit('saved'); else schedule(0);  // more edits arrived while this write was in flight
    }
    function settleFail(err, myEpoch) {
      if (myEpoch !== epoch) return;
      outstanding = 0;
      attempt++;
      emit('failed', err);
      scheduleRetry();
    }

    function startWrite() {
      const target = dirty, myEpoch = epoch;
      const snap = d.getSnapshot ? d.getSnapshot() : null;
      if (!snap) { dirty = saved; clearRetry(); emit('idle'); return Promise.resolve(false); }   // nothing may be written: drop, never guess
      outstanding = target;
      emit('saving');
      const p = Promise.resolve().then(() => d.write(snap));
      p.then(() => settleOk(target, myEpoch), err => settleFail(err, myEpoch));   // runs even if the answer comes late
      return new Promise(resolve => {
        let done = false;
        const t = st(() => { if (!done) { done = true; if (myEpoch === epoch) emit('waiting'); resolve(false); } }, ackMs);
        p.then(() => { if (!done) { done = true; ct(t); resolve(true); } }, () => { if (!done) { done = true; ct(t); resolve(false); } });
      });
    }

    function flush() {
      clearDebounce();
      if (running) {
        return running.then(ok => (ok && saved < dirty ? flush() : saved >= dirty));
      }
      if (saved >= dirty) return Promise.resolve(true);
      // The newest state was already sent and the server has not answered yet (e.g. offline): the SDK delivers it when the
      // connection returns. Sending it again would only pile up duplicates, so keep showing "waiting".
      if (outstanding >= dirty) { emit('waiting'); return Promise.resolve(false); }
      running = startWrite().then(ok => { running = null; return ok; });
      return running;
    }

    return {
      markDirty() { dirty++; emit('saving'); schedule(debounceMs); return dirty; },
      flush,
      hasUnsaved: () => dirty > saved,
      status: () => status,
      version: () => dirty,
      onSaved(fn) { savedListeners.add(fn); return () => savedListeners.delete(fn); },
      notifyOnline() { if (dirty > saved) { attempt = 0; clearRetry(); flush(); } },
      // sign-out, account switch or a failed load: nothing queued may reach any account afterwards
      reset() { epoch++; dirty = saved = 0; attempt = 0; outstanding = 0; running = null; clearDebounce(); clearRetry(); emit('idle'); }
    };
  }

  /* ---------- reminder index (contract with the reminder runner) ---------- */

  // The runner finds users with `where('nextReminderAt', '<=', now)`. Each save stores the earliest reminder that is still
  // worth sending (epoch ms), or removes the field. The 45-minute grace matches the runner: older reminders are skipped.
  const REMINDER_GRACE_MS = 45 * 60 * 1000;
  function nextReminderAt(state, now) {
    const d = state && state.deadlines;
    if (!d || !Array.isArray(d.items) || (d.prefs && d.prefs.emailRem === false)) return null;
    const t0 = Number.isFinite(now) ? now : Date.now();
    let next = null;
    d.items.forEach(it => {
      if (!it || it.completedAt) return;
      const t = new Date(it.due).getTime();
      if (!(t > t0)) return;                                  // overdue or invalid: no reminders
      (Array.isArray(it.reminders) ? it.reminders : []).forEach(m => {
        m = Number(m);
        if (!(m > 0)) return;
        const fireAt = t - m * 60000;
        if (fireAt + REMINDER_GRACE_MS <= t0) return;         // too old to be sent any more
        if (next === null || fireAt < next) next = fireAt;
      });
    });
    return next;
  }

  root.GradacusPersistence = {
    CLOUD, REMINDER_GRACE_MS, RETRY_STEPS_MS,
    classifyCloudDoc, guestHasWork, planGuestTransfer, preserveUnreadable,
    withTimeout, backoffMs, makeSaveQueue, nextReminderAt
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
