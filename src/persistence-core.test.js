import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '../persistence-core.js';

const P = globalThis.GradacusPersistence;
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const tick = async (ms = 0) => { await vi.advanceTimersByTimeAsync(ms); };

describe('classifyCloudDoc: never overwrite what we cannot read', () => {
  it('no document, or a document without records, is new', () => {
    expect(P.classifyCloudDoc(false, undefined).kind).toBe('new');
    expect(P.classifyCloudDoc(true, undefined).kind).toBe('new');
    expect(P.classifyCloudDoc(true, '').kind).toBe('new');
    expect(P.classifyCloudDoc(true, null).kind).toBe('new');
  });
  it('readable records are ok and returned', () => {
    const r = P.classifyCloudDoc(true, JSON.stringify({ courses: [], program: '136' }));
    expect(r.kind).toBe('ok');
    expect(r.state.program).toBe('136');
  });
  it.each([
    ['broken JSON', '{"courses": [1,2'],
    ['JSON without a course list', JSON.stringify({ program: '136' })],
    ['a JSON array', '[1,2,3]'],
    ['a JSON string', '"hello"'],
    ['a number', '42'],
    ['null literal', 'null']
  ])('%s is unreadable, never "new"', (_, raw) => {
    expect(P.classifyCloudDoc(true, raw).kind).toBe('unreadable');
  });
});

describe('planGuestTransfer', () => {
  it('moves device records into a brand-new account only', () => {
    expect(P.planGuestTransfer({ cloudKind: 'new', hasWork: true })).toBe('adopt');
  });
  it('an account that already has records is never merged or overwritten', () => {
    expect(P.planGuestTransfer({ cloudKind: 'ok', hasWork: true })).toBe('keep-separate');
  });
  it('does nothing when there is nothing on the device or the load failed', () => {
    expect(P.planGuestTransfer({ cloudKind: 'new', hasWork: false })).toBe('none');
    expect(P.planGuestTransfer({ cloudKind: 'unreadable', hasWork: true })).toBe('none');
    expect(P.planGuestTransfer({ cloudKind: null, hasWork: true })).toBe('none');
    expect(P.planGuestTransfer(undefined)).toBe('none');
  });
});

describe('guestHasWork (same definition the app always used)', () => {
  it('detects courses, plans, deadlines and prior records', () => {
    expect(P.guestHasWork(null)).toBe(false);
    expect(P.guestHasWork({ courses: [] })).toBe(false);
    expect(P.guestHasWork({ courses: [{}] })).toBe(true);
    expect(P.guestHasWork({ courses: [], planner: { semesters: [{ codes: ['CSE110'] }] } })).toBe(true);
    expect(P.guestHasWork({ courses: [], planner: { semesters: [{ codes: [] }] } })).toBe(false);
    expect(P.guestHasWork({ courses: [], deadlines: { items: [{}] } })).toBe(true);
    expect(P.guestHasWork({ courses: [], priorCgpa: '3.2' })).toBe(true);
    expect(P.guestHasWork({ courses: [], priorCgpa: 0 })).toBe(true);
  });
});

describe('preserveUnreadable', () => {
  const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), m }; };
  it('keeps a copy of what could not be read, once', () => {
    const s = store();
    expect(P.preserveUnreadable(s, 'k', '{broken')).toBe(true);
    expect(s.m.get('k.unreadable')).toBe('{broken');
    expect(P.preserveUnreadable(s, 'k', '{another')).toBe(false);      // the first copy is never replaced
    expect(s.m.get('k.unreadable')).toBe('{broken');
  });
  it('ignores empty input and failing storage', () => {
    expect(P.preserveUnreadable(store(), 'k', '')).toBe(false);
    expect(P.preserveUnreadable(store(), 'k', null)).toBe(false);
    expect(P.preserveUnreadable({ getItem() { throw new Error('blocked'); }, setItem() {} }, 'k', 'x')).toBe(false);
  });
});

describe('withTimeout', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('passes a timely answer through', async () => {
    await expect(P.withTimeout(Promise.resolve(7), 1000)).resolves.toBe(7);
  });
  it('passes a timely failure through', async () => {
    await expect(P.withTimeout(Promise.reject(new Error('boom')), 1000)).rejects.toThrow('boom');
  });
  it('gives up on a request that never answers', async () => {
    const p = P.withTimeout(new Promise(() => {}), 5000);
    const assertion = expect(p).rejects.toMatchObject({ code: 'gradacus/timeout' });
    await tick(5001);
    await assertion;
  });
});

describe('backoff', () => {
  it('grows and then stays at one minute', () => {
    expect([1, 2, 3, 4, 5, 6, 50].map(P.backoffMs)).toEqual([2000, 5000, 15000, 30000, 60000, 60000, 60000]);
    expect(P.backoffMs(0)).toBe(2000);
  });
});

describe('save queue', () => {
  let writes, statuses, snap, writeImpl, q;
  const make = (extra = {}) => P.makeSaveQueue({
    getSnapshot: () => snap,
    write: s => { writes.push(s); return writeImpl(s); },
    onStatus: (s, info) => statuses.push(s),
    ...extra
  });
  beforeEach(() => {
    vi.useFakeTimers();
    writes = []; statuses = []; snap = { uid: 'u1', json: '{"v":1}' };
    writeImpl = () => Promise.resolve();
    q = make();
  });
  afterEach(() => vi.useRealTimers());

  it('says "saved" only after the server confirmed, not when the write is merely sent', async () => {
    const w = deferred(); writeImpl = () => w.promise;
    q.markDirty();
    await tick(500);                                   // debounce elapsed: the write has been sent
    expect(writes).toHaveLength(1);
    expect(q.status()).toBe('saving');
    expect(q.hasUnsaved()).toBe(true);
    w.resolve();
    await tick(0);
    expect(q.status()).toBe('saved');
    expect(q.hasUnsaved()).toBe(false);
  });

  it('batches quick edits into one write', async () => {
    q.markDirty(); q.markDirty(); q.markDirty();
    await tick(500);
    expect(writes).toHaveLength(1);
  });

  it('shows "waiting" when no confirmation arrives, keeps the changes marked unsaved, and recovers when it finally does', async () => {
    const w = deferred(); writeImpl = () => w.promise;
    q.markDirty();
    await tick(500);
    await tick(12000);
    expect(q.status()).toBe('waiting');
    expect(q.hasUnsaved()).toBe(true);
    w.resolve();                                       // connection came back; the queued write goes through
    await tick(0);
    expect(q.status()).toBe('saved');
    expect(q.hasUnsaved()).toBe(false);
  });

  it('does not pile up duplicate writes while one is still unanswered, but does send newer edits', async () => {
    writeImpl = () => new Promise(() => {});
    q.markDirty(); await tick(500); await tick(12000);
    expect(q.status()).toBe('waiting');
    await tick(120000);                                // many retry intervals later
    q.notifyOnline(); await tick(0);
    expect(writes).toHaveLength(1);
    expect(q.status()).toBe('waiting');
    q.markDirty(); await tick(500);                    // a newer edit is a different state: it must be sent
    expect(writes).toHaveLength(2);
  });

  it('flush() does not hang forever when there is no confirmation', async () => {
    writeImpl = () => new Promise(() => {});
    q.markDirty();
    const result = q.flush();
    await tick(12001);
    await expect(result).resolves.toBe(false);
    expect(q.hasUnsaved()).toBe(true);
  });

  it('a failed write is reported, never marked saved, and retried with backoff', async () => {
    let n = 0; writeImpl = () => (++n === 1 ? Promise.reject(Object.assign(new Error('offline'), { code: 'unavailable' })) : Promise.resolve());
    q.markDirty();
    await tick(500);
    expect(q.status()).toBe('failed');
    expect(q.hasUnsaved()).toBe(true);
    await tick(2000);                                  // first retry step
    expect(writes).toHaveLength(2);
    expect(q.status()).toBe('saved');
    expect(q.hasUnsaved()).toBe(false);
  });

  it('does not retry while the browser reports it is offline, and retries at once when it comes back', async () => {
    let online = false; writeImpl = () => Promise.reject(new Error('offline'));
    q = make({ isOnline: () => online });
    q.markDirty();
    await tick(500);
    expect(writes).toHaveLength(1);
    await tick(70000);
    expect(writes).toHaveLength(1);                    // still offline: no pointless attempts
    online = true; writeImpl = () => Promise.resolve();
    q.notifyOnline();
    await tick(0);
    expect(writes).toHaveLength(2);
    expect(q.status()).toBe('saved');
  });

  it('keeps writes in order: one in flight at a time, the newest state is what ends up saved', async () => {
    const first = deferred(); let calls = 0;
    writeImpl = () => (++calls === 1 ? first.promise : Promise.resolve());
    snap = { uid: 'u1', json: 'v1' };
    q.markDirty(); await tick(500);
    snap = { uid: 'u1', json: 'v2' };
    q.markDirty(); await tick(500);
    expect(writes.map(w => w.json)).toEqual(['v1']);   // the second edit waits for the first
    first.resolve(); await tick(0); await tick(0);
    expect(writes.map(w => w.json)).toEqual(['v1', 'v2']);
    expect(q.status()).toBe('saved');
    expect(q.hasUnsaved()).toBe(false);
  });

  it('is not "saved" while a newer edit is still unsent', async () => {
    const first = deferred(); let calls = 0;
    writeImpl = () => (++calls === 1 ? first.promise : new Promise(() => {}));
    snap = { uid: 'u1', json: 'v1' };
    q.markDirty(); await tick(500);
    snap = { uid: 'u1', json: 'v2' };                  // a genuinely newer state (an identical one would need no write at all)
    q.markDirty();
    first.resolve(); await tick(0);
    expect(q.status()).not.toBe('saved');
    expect(q.hasUnsaved()).toBe(true);
  });

  it('writes nothing when no account may be written to (signed out, other account, not loaded)', async () => {
    snap = null;
    q.markDirty();
    await tick(500);
    expect(writes).toHaveLength(0);
    expect(q.hasUnsaved()).toBe(false);
    expect(q.status()).toBe('idle');
  });

  it('reset() cancels queued saves and ignores answers that arrive afterwards', async () => {
    const w = deferred(); writeImpl = () => w.promise;
    q.markDirty(); await tick(500);                    // in flight
    q.markDirty();                                     // and another queued
    q.reset();
    w.resolve(); await tick(1000);
    expect(writes).toHaveLength(1);                    // the queued edit never reached anyone
    expect(q.hasUnsaved()).toBe(false);
    expect(q.status()).toBe('idle');
  });

  it('a queued save from one account cannot run after a reset even if the timer was pending', async () => {
    q.markDirty();
    q.reset();
    await tick(5000);
    expect(writes).toHaveLength(0);
  });

  it('tells listeners which version was confirmed', async () => {
    const seen = []; q.onSaved(v => seen.push(v));
    const v = q.markDirty();
    await tick(500);
    expect(seen).toEqual([v]);
  });

  it('a throwing status listener cannot break saving', async () => {
    q = make({ onStatus: () => { throw new Error('ui broke'); } });
    q.markDirty(); await tick(500);
    expect(writes).toHaveLength(1);
    expect(q.hasUnsaved()).toBe(false);
  });

  it('flush() with nothing to save resolves true without writing', async () => {
    await expect(q.flush()).resolves.toBe(true);
    expect(writes).toHaveLength(0);
  });

  it('flush() waits for a write already in flight', async () => {
    const w = deferred(); writeImpl = () => w.promise;
    q.markDirty(); await tick(500);
    let done = false; q.flush().then(() => { done = true; });
    await tick(0);
    expect(done).toBe(false);
    w.resolve(); await tick(0);
    expect(done).toBe(true);
  });
});

describe('nextReminderAt (what the reminder runner queries)', () => {
  const now = Date.parse('2026-12-13T10:00:00Z');
  const item = (dueOffsetMin, reminders, extra = {}) => ({ due: new Date(now + dueOffsetMin * 60000).toISOString(), reminders, ...extra });
  const st = (items, prefs) => ({ deadlines: { items, prefs } });
  it('is the earliest pending reminder across deadlines', () => {
    const s = st([item(60 * 24 * 3, [1440, 60]), item(60 * 5, [60])]);
    expect(P.nextReminderAt(s, now)).toBe(now + (60 * 5 - 60) * 60000);
  });
  it('is null when email reminders are off, nothing is pending, or there are no deadlines', () => {
    expect(P.nextReminderAt(st([item(600, [60])], { emailRem: false }), now)).toBeNull();
    expect(P.nextReminderAt(st([item(600, [])]), now)).toBeNull();
    expect(P.nextReminderAt({}, now)).toBeNull();
    expect(P.nextReminderAt(null, now)).toBeNull();
    expect(P.nextReminderAt({ deadlines: { items: 'x' } }, now)).toBeNull();
  });
  it('ignores completed, overdue and invalid deadlines and bad reminder values', () => {
    expect(P.nextReminderAt(st([item(600, [60], { completedAt: '2026-12-13T09:00:00Z' })]), now)).toBeNull();
    expect(P.nextReminderAt(st([item(-10, [60])]), now)).toBeNull();
    expect(P.nextReminderAt(st([{ due: 'not a date', reminders: [60] }]), now)).toBeNull();
    expect(P.nextReminderAt(st([item(600, [0, -5, 'x', null])]), now)).toBeNull();
    expect(P.nextReminderAt(st([null, undefined]), now)).toBeNull();
  });
  it('still returns a reminder that is late by less than the 45-minute grace, drops one that is later', () => {
    const within = st([item(60 + 10, [120])]);          // due in 70 min, reminder 120 min before: it was due 50 minutes ago, beyond the grace
    expect(P.nextReminderAt(within, now)).toBeNull();
    const ok = st([item(60 + 30, [120])]);              // fire time was 30 minutes ago: still inside the grace window
    expect(P.nextReminderAt(ok, now)).toBe(now - 30 * 60000);
  });
});
