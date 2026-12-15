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

   Added in Cycle 9 (data reliability)
     - commitWithRevision : the one way an account document is written: a compare-and-set on `rev`, so a save can
                            never silently replace changes made on another device or tab
     - classifyWriteError : network / auth / conflict / rejected / too-large, so each failure is described accurately
     - pending-draft helpers and planRecovery : unconfirmed edits kept on this device, and what to do with them later
     - fingerprint        : recognises a device copy that an interrupted migration already moved into the account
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
  //  'already-synced' the account already holds exactly this device copy (an earlier move was confirmed by the server but
  //                  the page closed before the device copy was removed): remove the device copy, add nothing
  function planGuestTransfer(o) {
    const x = o || {};
    if (!x.hasWork) return 'none';
    if (x.cloudKind === CLOUD.NEW) return 'adopt';
    if (x.cloudKind === CLOUD.OK) return x.alreadyAdopted ? 'already-synced' : 'keep-separate';
    return 'none';
  }

  // Small, stable, non-cryptographic hash (two FNV-1a passes). It only has to tell "the same text" from "different text".
  function fingerprint(text) {
    const s = String(text == null ? '' : text);
    let a = 0x811c9dc5, b = 0x01000193 ^ s.length;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193) >>> 0;
      b = Math.imul(b ^ ((c << 5) | (c >>> 3)), 0x85ebca6b) >>> 0;
    }
    return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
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

  /* ---------- why a write failed ---------- */

  // kind: 'conflict' (the account changed elsewhere), 'auth' (the session or permission is gone), 'too-large' and
  // 'rejected' (retrying the same bytes can never succeed), 'network' (connection / server trouble) or 'unknown'.
  // retry: whether sending the same save again later can reasonably succeed on its own.
  const NETWORK_CODES = ['unavailable', 'deadline-exceeded', 'network-request-failed', 'cancelled', 'aborted', 'resource-exhausted', 'internal', 'data-loss', 'gradacus/timeout', 'too-many-requests'];
  const AUTH_CODES = ['unauthenticated', 'permission-denied', 'user-token-expired', 'invalid-user-token', 'user-disabled', 'user-not-found', 'requires-recent-login'];
  const REJECTED_CODES = ['invalid-argument', 'out-of-range', 'failed-precondition', 'already-exists', 'not-found'];
  function classifyWriteError(err) {
    const raw = err && err.code ? String(err.code) : '';
    const code = raw.replace(/^(firestore|auth|functions)\//, '');
    if (raw === 'gradacus/conflict') return { kind: 'conflict', retry: false };
    if (raw === 'gradacus/too-large') return { kind: 'too-large', retry: false };
    if (raw === 'gradacus/invalid') return { kind: 'rejected', retry: false };
    if (AUTH_CODES.indexOf(code) !== -1) return { kind: 'auth', retry: false };
    if (REJECTED_CODES.indexOf(code) !== -1) return { kind: 'rejected', retry: false };
    if (NETWORK_CODES.indexOf(code) !== -1 || NETWORK_CODES.indexOf(raw) !== -1) return { kind: 'network', retry: true };
    return { kind: 'unknown', retry: true };
  }

  /* ---------- the one way an account document is written ---------- */

  const MAX_DOC_BYTES = 900000;     // Firestore's limit is 1 MiB per document; stay clear of it. firestore.rules enforces the same figure.
  function utf8Bytes(str) {
    let n = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c < 0x80) n += 1; else if (c < 0x800) n += 2;
      else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; } else n += 3;
    }
    return n;
  }
  function coded(code, message, extra) { return Object.assign(new Error(message), { code }, extra || {}); }

  // tx: a Firestore transaction ({ get(ref) -> snapshot, set(ref, data, opts) }); ref: the account document.
  // snap: { json, nextReminderAt, adoptedFp? }.  ctx: { baseRev, writerId, nowIso, schemaVersion, deleteField }.
  //   baseRev = the revision this page last loaded or wrote (0 = the account had no records).
  // The write happens only if the stored revision is still baseRev. Otherwise nothing is written and the error carries the
  // stored copy, so the app can ask the student instead of overwriting it. Resolves { rev, outcome }.
  async function commitWithRevision(tx, ref, snap, ctx) {
    if (typeof snap.json !== 'string' || snap.json === '') throw coded('gradacus/invalid', 'Nothing to save');
    if (utf8Bytes(snap.json) > MAX_DOC_BYTES) throw coded('gradacus/too-large', 'Records are too large to save');
    const cur = await tx.get(ref);
    const data = cur && cur.exists ? cur.data() : null;
    const remoteRev = data && Number.isInteger(data.rev) && data.rev >= 0 ? data.rev : 0;
    const remoteJson = data && typeof data.data === 'string' ? data.data : null;
    if (remoteRev !== ctx.baseRev) {
      // An earlier attempt of this page may have landed although its answer never arrived, or another device saved identical
      // records. Either way the account already holds exactly these records: that is a success, not a conflict.
      if (remoteJson === snap.json) return { rev: remoteRev, outcome: 'already-saved' };
      throw coded('gradacus/conflict', 'The account was changed somewhere else', {
        remote: { rev: remoteRev, json: remoteJson, updatedAt: data && data.updatedAt || null, writerId: data && data.writerId || null,
                  nextReminderAt: data && data.nextReminderAt !== undefined ? data.nextReminderAt : null }
      });
    }
    const rev = remoteRev + 1;
    const doc = {
      data: snap.json, rev, updatedAt: ctx.nowIso, writerId: ctx.writerId, schemaVersion: ctx.schemaVersion,
      nextReminderAt: snap.nextReminderAt === null || snap.nextReminderAt === undefined ? ctx.deleteField : snap.nextReminderAt
    };
    if (snap.adoptedFp) doc.adoptedGuestFp = snap.adoptedFp;
    tx.set(ref, doc, { merge: true });
    return { rev, outcome: 'written' };
  }

  /* ---------- changes this device holds that the server has not confirmed ---------- */

  const PENDING_PREFIX = 'gradacus-pending:';
  const pendingKey = uid => PENDING_PREFIX + uid;

  // Kept only for what is genuinely on this device. It says nothing about what the server holds.
  function writePending(storage, uid, rec) {
    if (!storage || !uid || !rec || typeof rec.json !== 'string') return false;
    try {
      // adoptFp: set while records from this device's guest copy are being moved into the account (see planGuestTransfer)
      storage.setItem(pendingKey(uid), JSON.stringify({ v: 1, uid, json: rec.json, baseRev: rec.baseRev, at: rec.at || null, adoptFp: rec.adoptFp || null }));
      return true;
    } catch (_) { return false; }
  }
  function readPending(storage, uid) {
    if (!storage || !uid) return null;
    try {
      const raw = storage.getItem(pendingKey(uid));
      if (!raw) return null;
      const r = JSON.parse(raw);
      if (!r || r.v !== 1 || r.uid !== uid || typeof r.json !== 'string' || !Number.isInteger(r.baseRev)) return null;
      return r;
    } catch (_) { return null; }
  }
  function clearPending(storage, uid) { try { if (storage && uid) storage.removeItem(pendingKey(uid)); } catch (_) { /* ignore */ } }

  // pending: readPending result; cloud: { rev, json } as just loaded (json null when the account has no records).
  //  none      nothing kept on this device
  //  discard   the account already holds exactly these changes
  //  restore   the account has not changed since these edits were made: put them back and save them
  //  conflict  the account changed after these edits were made: never choose silently
  function planRecovery(pending, cloud) {
    if (!pending) return { action: 'none' };
    const c = cloud || {};
    if (pending.json === c.json) return { action: 'discard' };
    if (pending.baseRev === (Number.isInteger(c.rev) ? c.rev : 0)) return { action: 'restore' };
    return { action: 'conflict' };
  }

  /* ---------- the save queue ---------- */

  const RETRY_STEPS_MS = [2000, 5000, 15000, 30000, 60000];
  const backoffMs = attempt => RETRY_STEPS_MS[Math.min(Math.max(attempt, 1), RETRY_STEPS_MS.length) - 1];

  // deps:
  //   getSnapshot() -> { uid, json, sig?, ... } | null   read at write time; null = nothing may be written (signed out, other account, not loaded)
  //   write(snapshot) -> Promise                          resolves only when the server confirmed the write
  //   onStatus(status, info, detail)                      status: 'idle' | 'saving' | 'saved' | 'waiting' | 'failed' | 'conflict' | 'auth'
  //   isOnline() -> boolean                               optional
  //   setTimer / clearTimer                               optional (tests)
  //   debounceMs (500), ackTimeoutMs (12000)
  // 'conflict' and 'auth' stop all writing until resume() or reset(): retrying cannot fix either, and a conflict must be
  // decided by the student, never by a retry.
  function makeSaveQueue(deps) {
    const d = deps || {};
    const st = d.setTimer || setTimeout, ct = d.clearTimer || clearTimeout;
    const debounceMs = d.debounceMs == null ? 500 : d.debounceMs;
    const ackMs = d.ackTimeoutMs == null ? 12000 : d.ackTimeoutMs;
    const isOnline = d.isOnline || (() => true);
    const emitStatus = d.onStatus || (() => {});

    let dirty = 0, saved = 0, epoch = 0, attempt = 0, outstanding = 0;   // outstanding: newest version sent and not yet answered
    let status = 'idle', running = null, debounceT = null, retryT = null;
    let blocked = null;          // null | 'conflict' | 'auth'
    let baseline = null;         // signature of the newest records the server confirmed: an identical snapshot needs no write
    const savedListeners = new Set();

    function emit(s, info, detail) { status = s; try { emitStatus(s, info, detail); } catch (_) { /* a status listener must never break saving */ } }
    function clearDebounce() { if (debounceT !== null) { ct(debounceT); debounceT = null; } }
    function clearRetry() { if (retryT !== null) { ct(retryT); retryT = null; } }
    function schedule(ms) { clearDebounce(); debounceT = st(() => { debounceT = null; flush(); }, ms); }
    function notifySaved() { savedListeners.forEach(fn => { try { fn(saved); } catch (_) { /* ignore */ } }); }

    function scheduleRetry() {
      clearRetry();
      retryT = st(() => { retryT = null; if (!blocked && dirty > saved && isOnline()) flush(); }, backoffMs(attempt));
    }

    function settleOk(target, myEpoch, sig) {
      if (myEpoch !== epoch) return;                        // signed out / switched account since: ignore this late answer
      saved = Math.max(saved, target);
      baseline = sig;
      if (outstanding <= saved) outstanding = 0;
      attempt = 0; clearRetry();
      notifySaved();
      if (saved >= dirty) emit('saved'); else schedule(0);  // more edits arrived while this write was in flight
    }
    function settleFail(err, myEpoch) {
      if (myEpoch !== epoch) return;
      outstanding = 0;
      attempt++;
      const k = classifyWriteError(err);
      if (k.kind === 'conflict' || k.kind === 'auth') {
        blocked = k.kind; clearRetry(); clearDebounce();
        emit(k.kind, err, k);
        return;
      }
      emit('failed', err, k);
      if (k.retry) scheduleRetry();
    }

    function startWrite() {
      const target = dirty, myEpoch = epoch;
      const snap = d.getSnapshot ? d.getSnapshot() : null;
      if (!snap) { dirty = saved; clearRetry(); emit('idle'); return Promise.resolve(false); }   // nothing may be written: drop, never guess
      const sig = snap.sig != null ? snap.sig : snap.json;
      if (baseline !== null && sig === baseline) {         // the server already holds exactly this: no write, no repeat
        saved = Math.max(saved, target); outstanding = 0; attempt = 0; clearRetry();
        notifySaved(); emit('saved');
        return Promise.resolve(true);
      }
      outstanding = target;
      emit('saving');
      const p = Promise.resolve().then(() => d.write(snap));
      p.then(() => settleOk(target, myEpoch, sig), err => settleFail(err, myEpoch));   // runs even if the answer comes late
      return new Promise(resolve => {
        let done = false;
        const t = st(() => { if (!done) { done = true; if (myEpoch === epoch && !blocked) emit('waiting'); resolve(false); } }, ackMs);
        p.then(() => { if (!done) { done = true; ct(t); resolve(true); } }, () => { if (!done) { done = true; ct(t); resolve(false); } });
      });
    }

    function flush() {
      clearDebounce();
      if (blocked) return Promise.resolve(false);
      if (running) {
        return running.then(ok => (ok && saved < dirty ? flush() : saved >= dirty));
      }
      if (saved >= dirty) return Promise.resolve(true);
      // The newest state was already sent and the server has not answered yet (e.g. offline): sending it again would only
      // pile up duplicates, so keep showing "waiting".
      if (outstanding >= dirty) { emit('waiting'); return Promise.resolve(false); }
      running = startWrite().then(ok => { running = null; return ok; });
      return running;
    }

    return {
      markDirty() { dirty++; emit(blocked || 'saving'); if (!blocked) schedule(debounceMs); return dirty; },
      flush,
      hasUnsaved: () => dirty > saved,
      status: () => status,
      blockedKind: () => blocked,
      version: () => dirty,
      onSaved(fn) { savedListeners.add(fn); return () => savedListeners.delete(fn); },
      // The records the server holds (after a load, or after the student chose which copy to keep): later identical snapshots are not re-sent.
      setBaseline(sig) { baseline = sig == null ? null : sig; },
      notifyOnline() { if (!blocked && dirty > saved) { attempt = 0; clearRetry(); flush(); } },
      // Stop all writing until the student has decided something (e.g. which of two versions to keep). Same state as a detected conflict.
      hold() { blocked = 'conflict'; clearRetry(); clearDebounce(); emit('conflict'); },
      // After the student resolved a conflict, or signed in again: start writing again.
      resume() {
        blocked = null; attempt = 0; clearRetry();
        if (dirty > saved) { emit('saving'); return flush(); }
        emit('idle'); return Promise.resolve(true);
      },
      // sign-out, account switch or a failed load: nothing queued may reach any account afterwards
      reset() { epoch++; dirty = saved = 0; attempt = 0; outstanding = 0; running = null; blocked = null; baseline = null; clearDebounce(); clearRetry(); emit('idle'); }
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
    MAX_DOC_BYTES,
    classifyCloudDoc, guestHasWork, planGuestTransfer, preserveUnreadable, fingerprint,
    classifyWriteError, commitWithRevision, utf8Bytes,
    pendingKey, writePending, readPending, clearPending, planRecovery,
    withTimeout, backoffMs, makeSaveQueue, nextReminderAt
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
