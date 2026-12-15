import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '../persistence-core.js';

const P = globalThis.GradacusPersistence;
const tick = async (ms = 0) => { await vi.advanceTimersByTimeAsync(ms); };
const DEL = { __delete: true };

/* ---------- an in-memory Firestore with real optimistic-concurrency transactions ---------- */
function makeCloud() {
  const docs = new Map();            // path -> { data, v }
  let reachable = true, lose = 0;    // lose: number of upcoming commits whose ANSWER is lost (the write still lands)
  const cloud = {
    docs, writes: 0,
    setReachable(b) { reachable = !!b; },
    loseNextAnswers(n) { lose = n; },
    seed(path, data) { docs.set(path, { data: { ...data }, v: 1 }); },
    get(path) { const d = docs.get(path); return d ? d.data : null; },
    ref: path => ({ path }),
    async runTransaction(fn) {
      for (let attempt = 0; attempt < 5; attempt++) {
        if (!reachable) throw Object.assign(new Error('offline'), { code: 'unavailable' });
        const seen = new Map(), pending = [];
        const tx = {
          async get(ref) { await Promise.resolve(); const d = docs.get(ref.path); seen.set(ref.path, d ? d.v : 0); return { exists: !!d, data: () => d ? JSON.parse(JSON.stringify(d.data)) : undefined }; },
          set(ref, data, opts) { pending.push({ ref, data, merge: !!(opts && opts.merge) }); }
        };
        const result = await fn(tx);
        await Promise.resolve();
        const clean = [...seen].every(([path, v]) => (docs.get(path) ? docs.get(path).v : 0) === v);
        if (!clean) continue;                                  // someone committed in between: run the callback again
        pending.forEach(w => {
          const cur = docs.get(w.ref.path);
          const next = w.merge && cur ? { ...cur.data } : {};
          Object.keys(w.data).forEach(k => { if (w.data[k] === DEL) delete next[k]; else next[k] = w.data[k]; });
          docs.set(w.ref.path, { data: next, v: (cur ? cur.v : 0) + 1 });
          cloud.writes++;
        });
        if (lose > 0) { lose--; throw Object.assign(new Error('answer lost'), { code: 'deadline-exceeded' }); }
        return result;
      }
      throw Object.assign(new Error('contention'), { code: 'aborted' });
    }
  };
  return cloud;
}

/* ---------- one browser tab / device ---------- */
function makeDevice(cloud, id, uid = 'u1') {
  const path = 'users/' + uid;
  const dev = {
    id, uid, state: null, baseRev: 0, statuses: [], conflict: null,
    storage: (() => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m }; })()
  };
  dev.queue = P.makeSaveQueue({
    getSnapshot: () => ({ uid, json: JSON.stringify(dev.state), sig: JSON.stringify(dev.state) + '|' + dev.baseRev, nextReminderAt: null }),
    write: snap => cloud.runTransaction(tx => P.commitWithRevision(tx, cloud.ref(path), snap, { baseRev: dev.baseRev, writerId: id, nowIso: 'T', schemaVersion: 3, deleteField: DEL }))
      .then(r => { dev.baseRev = r.rev; return r; }),
    onStatus: (s, info) => { dev.statuses.push(s); if (s === 'conflict') dev.conflict = info; },
    isOnline: () => true
  });
  dev.load = async () => {
    const d = cloud.get(path);
    const found = P.classifyCloudDoc(!!d, d && d.data);
    dev.baseRev = d && Number.isInteger(d.rev) ? d.rev : 0;
    dev.state = found.kind === 'ok' ? found.state : { courses: [] };
    dev.queue.setBaseline(d && d.data ? JSON.stringify(dev.state) + '|' + dev.baseRev : null);
  };
  dev.edit = fn => { fn(dev.state); dev.queue.markDirty(); };
  return dev;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const seed = (cloud, state, rev = 1, extra = {}) => cloud.seed('users/u1', { data: JSON.stringify(state), rev, ...extra });
const course = (id, grade = 'A') => ({ id, code: id.toUpperCase(), credits: 3, grade, included: true });

describe('no silent overwrite between devices', () => {
  it('two devices edit from the same starting point: the second save is stopped, not applied', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [course('c1')] });
    const a = makeDevice(cloud, 'A'), b = makeDevice(cloud, 'B');
    await a.load(); await b.load();
    a.edit(s => s.courses.push(course('c2')));
    await tick(600);
    expect(a.statuses.at(-1)).toBe('saved');
    b.edit(s => { s.courses[0].grade = 'F'; });
    await tick(600);
    expect(b.statuses.at(-1)).toBe('conflict');
    expect(b.queue.hasUnsaved()).toBe(true);
    // The account still holds device A's records exactly; device B's edit did not touch it.
    const stored = JSON.parse(cloud.get('users/u1').data);
    expect(stored.courses.map(c => c.id)).toEqual(['c1', 'c2']);
    expect(stored.courses[0].grade).toBe('A');
    expect(cloud.get('users/u1').rev).toBe(2);
  });
  it('the conflict carries the stored copy so the student can compare and choose', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [] });
    const a = makeDevice(cloud, 'A'), b = makeDevice(cloud, 'B');
    await a.load(); await b.load();
    a.edit(s => s.courses.push(course('x')));
    await tick(600);
    b.edit(s => s.courses.push(course('y')));
    await tick(600);
    expect(b.conflict.code).toBe('gradacus/conflict');
    expect(JSON.parse(b.conflict.remote.json).courses.map(c => c.id)).toEqual(['x']);
    expect(b.conflict.remote.rev).toBe(2);
    expect(b.conflict.remote.writerId).toBe('A');
  });
  it('simultaneous saves from two devices: exactly one lands, the other is a conflict', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [] });
    const a = makeDevice(cloud, 'A'), b = makeDevice(cloud, 'B');
    await a.load(); await b.load();
    a.edit(s => s.courses.push(course('fromA')));
    b.edit(s => s.courses.push(course('fromB')));
    await tick(600);
    const outcomes = [a.statuses.at(-1), b.statuses.at(-1)].sort();
    expect(outcomes).toEqual(['conflict', 'saved']);
    expect(cloud.get('users/u1').rev).toBe(2);
    expect(JSON.parse(cloud.get('users/u1').data).courses).toHaveLength(1);
  });
  it('a conflicted queue stops writing and does not retry on its own', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [] });
    const a = makeDevice(cloud, 'A'), b = makeDevice(cloud, 'B');
    await a.load(); await b.load();
    a.edit(s => s.courses.push(course('x'))); await tick(600);
    b.edit(s => s.courses.push(course('y'))); await tick(600);
    const writesBefore = cloud.writes;
    await tick(5 * 60 * 1000);
    b.queue.notifyOnline(); await tick(1000);
    b.edit(s => s.courses.push(course('z'))); await tick(1000);       // even a further edit waits for the student's decision
    expect(cloud.writes).toBe(writesBefore);
    expect(b.queue.blockedKind()).toBe('conflict');
    expect(b.statuses.at(-1)).toBe('conflict');
  });
  it('"keep this device\'s version": after the student chooses, the next save goes through with the new revision', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [] });
    const a = makeDevice(cloud, 'A'), b = makeDevice(cloud, 'B');
    await a.load(); await b.load();
    a.edit(s => s.courses.push(course('x'))); await tick(600);
    b.edit(s => s.courses.push(course('y'))); await tick(600);
    b.baseRev = b.conflict.remote.rev;               // the app adopts the revision it was told about, after the student's explicit choice
    await b.queue.resume(); await tick(600);
    expect(b.statuses.at(-1)).toBe('saved');
    expect(cloud.get('users/u1').rev).toBe(3);
    expect(JSON.parse(cloud.get('users/u1').data).courses.map(c => c.id)).toEqual(['y']);
  });
  it('"use the saved version": the unsaved edit is dropped and the account copy is shown', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [] });
    const a = makeDevice(cloud, 'A'), b = makeDevice(cloud, 'B');
    await a.load(); await b.load();
    a.edit(s => s.courses.push(course('x'))); await tick(600);
    b.edit(s => s.courses.push(course('y'))); await tick(600);
    b.queue.reset(); await b.load();
    expect(b.state.courses.map(c => c.id)).toEqual(['x']);
    expect(b.queue.hasUnsaved()).toBe(false);
  });
  it('a deleted record does not come back when the other device saves from an older copy', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [course('c1'), course('c2')] });
    const a = makeDevice(cloud, 'A'), b = makeDevice(cloud, 'B');
    await a.load(); await b.load();
    a.edit(s => { s.courses = s.courses.filter(c => c.id !== 'c2'); }); await tick(600);   // A deletes c2
    b.edit(s => { s.courses[0].grade = 'B'; }); await tick(600);                           // B still has c2 in its copy
    expect(b.statuses.at(-1)).toBe('conflict');
    expect(JSON.parse(cloud.get('users/u1').data).courses.map(c => c.id)).toEqual(['c1']);   // c2 stays deleted
  });
});

describe('interrupted answers never duplicate or falsely confirm', () => {
  it('the write landed but the answer was lost: the retry recognises its own write and does not conflict or write twice', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [] });
    const a = makeDevice(cloud, 'A'); await a.load();
    cloud.loseNextAnswers(1);
    a.edit(s => s.courses.push(course('x')));
    await tick(600);
    expect(a.statuses.at(-1)).toBe('failed');            // not "saved": no confirmation arrived
    expect(cloud.get('users/u1').rev).toBe(2);           // ...although the server did take it
    await tick(2000);                                    // first retry
    expect(a.statuses.at(-1)).toBe('saved');
    expect(cloud.get('users/u1').rev).toBe(2);           // not bumped again, not a duplicate write
    expect(JSON.parse(cloud.get('users/u1').data).courses).toHaveLength(1);
    expect(a.baseRev).toBe(2);
  });
  it('"saved" is never reported while the server is unreachable, and the edit is kept for retry', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [] });
    const a = makeDevice(cloud, 'A'); await a.load();
    cloud.setReachable(false);
    a.edit(s => s.courses.push(course('x')));
    await tick(600);
    expect(a.statuses).not.toContain('saved');
    expect(a.statuses.at(-1)).toBe('failed');
    expect(a.queue.hasUnsaved()).toBe(true);
    cloud.setReachable(true);
    await tick(2000);
    expect(a.statuses.at(-1)).toBe('saved');
    expect(a.queue.hasUnsaved()).toBe(false);
    expect(JSON.parse(cloud.get('users/u1').data).courses).toHaveLength(1);
  });
  it('many rapid edits become few writes, and the final state is what is stored', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [course('c1', '')] });
    const a = makeDevice(cloud, 'A'); await a.load();
    for (const g of ['A', 'B', 'C', 'D', 'F', 'A-']) { a.edit(s => { s.courses[0].grade = g; }); await tick(50); }
    await tick(1000);
    expect(cloud.writes).toBe(1);
    expect(JSON.parse(cloud.get('users/u1').data).courses[0].grade).toBe('A-');
  });
  it('an edit that returns to the saved state needs no write at all', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [course('c1', 'A')] });
    const a = makeDevice(cloud, 'A'); await a.load();
    a.edit(s => { s.courses[0].grade = 'B'; });
    a.edit(s => { s.courses[0].grade = 'A'; });
    await tick(600);
    expect(cloud.writes).toBe(0);
    expect(a.statuses.at(-1)).toBe('saved');
  });
  it('opening the app (a render that "saves") writes nothing when nothing changed', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [course('c1')] });
    const a = makeDevice(cloud, 'A'); await a.load();
    a.queue.markDirty(); a.queue.markDirty(); a.queue.markDirty();
    await tick(600);
    expect(cloud.writes).toBe(0);
  });
});

describe('commitWithRevision', () => {
  const ctx = (o = {}) => ({ baseRev: 0, writerId: 'W', nowIso: 'T', schemaVersion: 3, deleteField: DEL, ...o });
  it('creates the first revision for an account with no records', async () => {
    const cloud = makeCloud();
    const r = await cloud.runTransaction(tx => P.commitWithRevision(tx, cloud.ref('users/n'), { json: '{"courses":[]}', nextReminderAt: null }, ctx()));
    expect(r).toEqual({ rev: 1, outcome: 'written' });
    expect(cloud.get('users/n')).toMatchObject({ rev: 1, writerId: 'W', data: '{"courses":[]}' });
  });
  it('treats an old document without a revision as revision 0', async () => {
    const cloud = makeCloud(); cloud.seed('users/o', { data: '{"courses":[]}' });
    const r = await cloud.runTransaction(tx => P.commitWithRevision(tx, cloud.ref('users/o'), { json: '{"courses":[1]}', nextReminderAt: 5 }, ctx()));
    expect(r.rev).toBe(1);
    expect(cloud.get('users/o').nextReminderAt).toBe(5);
  });
  it('removes the reminder index when there is nothing left to remind', async () => {
    const cloud = makeCloud(); cloud.seed('users/o', { data: '{"courses":[]}', rev: 1, nextReminderAt: 9 });
    await cloud.runTransaction(tx => P.commitWithRevision(tx, cloud.ref('users/o'), { json: '{"courses":[2]}', nextReminderAt: null }, ctx({ baseRev: 1 })));
    expect('nextReminderAt' in cloud.get('users/o')).toBe(false);
  });
  it('refuses to create over a document that appeared after this page loaded (new account on two devices)', async () => {
    const cloud = makeCloud(); cloud.seed('users/n', { data: '{"courses":[{"id":"theirs"}]}', rev: 1 });
    await expect(cloud.runTransaction(tx => P.commitWithRevision(tx, cloud.ref('users/n'), { json: '{"courses":[]}', nextReminderAt: null }, ctx())))
      .rejects.toMatchObject({ code: 'gradacus/conflict' });
    expect(JSON.parse(cloud.get('users/n').data).courses[0].id).toBe('theirs');
  });
  it('records which device copy was moved in, so an interrupted move can be recognised later', async () => {
    const cloud = makeCloud();
    await cloud.runTransaction(tx => P.commitWithRevision(tx, cloud.ref('users/n'), { json: '{"courses":[]}', nextReminderAt: null, adoptedFp: 'abc123' }, ctx()));
    expect(cloud.get('users/n').adoptedGuestFp).toBe('abc123');
  });
  it('refuses records over the size limit instead of retrying for ever', async () => {
    const cloud = makeCloud();
    const big = '{"courses":[],"x":"' + 'é'.repeat(500000) + '"}';       // 2 bytes each in UTF-8
    await expect(cloud.runTransaction(tx => P.commitWithRevision(tx, cloud.ref('users/b'), { json: big }, ctx()))).rejects.toMatchObject({ code: 'gradacus/too-large' });
    expect(cloud.get('users/b')).toBeNull();
  });
  it('utf8Bytes counts multi-byte characters', () => {
    expect(P.utf8Bytes('abc')).toBe(3);
    expect(P.utf8Bytes('é')).toBe(2);
    expect(P.utf8Bytes('€')).toBe(3);
    expect(P.utf8Bytes('😀')).toBe(4);
  });
});

describe('classifyWriteError', () => {
  it.each([
    ['gradacus/conflict', 'conflict', false], ['gradacus/too-large', 'too-large', false],
    ['permission-denied', 'auth', false], ['unauthenticated', 'auth', false], ['auth/user-token-expired', 'auth', false], ['auth/user-disabled', 'auth', false],
    ['unavailable', 'network', true], ['deadline-exceeded', 'network', true], ['gradacus/timeout', 'network', true], ['aborted', 'network', true], ['resource-exhausted', 'network', true],
    ['invalid-argument', 'rejected', false], ['failed-precondition', 'rejected', false],
    ['something-new', 'unknown', true], ['', 'unknown', true]
  ])('%s -> %s (retry %s)', (code, kind, retry) => {
    expect(P.classifyWriteError({ code })).toEqual({ kind, retry });
  });
  it('copes with non-error values', () => {
    expect(P.classifyWriteError(null).kind).toBe('unknown');
    expect(P.classifyWriteError('boom').kind).toBe('unknown');
  });
});

describe('expired or revoked sessions', () => {
  it('an auth failure stops retrying, says so, and keeps the edit marked unsaved', async () => {
    let calls = 0; const statuses = [];
    const q = P.makeSaveQueue({
      getSnapshot: () => ({ uid: 'u', json: 'j' }), write: () => { calls++; return Promise.reject(Object.assign(new Error('x'), { code: 'permission-denied' })); },
      onStatus: s => statuses.push(s)
    });
    q.markDirty(); await tick(600);
    expect(statuses.at(-1)).toBe('auth');
    expect(q.hasUnsaved()).toBe(true);
    await tick(10 * 60 * 1000);
    expect(calls).toBe(1);                       // no pointless retries
  });
  it('resume() after signing back in sends the kept edit', async () => {
    let fail = true, calls = 0; const statuses = [];
    const q = P.makeSaveQueue({
      getSnapshot: () => ({ uid: 'u', json: 'j' }), write: () => { calls++; return fail ? Promise.reject(Object.assign(new Error('x'), { code: 'unauthenticated' })) : Promise.resolve(); },
      onStatus: s => statuses.push(s)
    });
    q.markDirty(); await tick(600);
    fail = false;
    await q.resume(); await tick(0);
    expect(statuses.at(-1)).toBe('saved');
    expect(calls).toBe(2);
  });
  it('a size or validity rejection is reported as failed and is not retried automatically', async () => {
    let calls = 0; const statuses = [];
    const q = P.makeSaveQueue({
      getSnapshot: () => ({ uid: 'u', json: 'j' }), write: () => { calls++; return Promise.reject(Object.assign(new Error('x'), { code: 'gradacus/too-large' })); },
      onStatus: s => statuses.push(s)
    });
    q.markDirty(); await tick(600); await tick(5 * 60 * 1000);
    expect(statuses.at(-1)).toBe('failed');
    expect(calls).toBe(1);
  });
});

describe('changes kept on this device and what happens to them later', () => {
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m }; };
  it('round-trips and is tied to one account', () => {
    const s = mem();
    expect(P.writePending(s, 'u1', { json: '{"courses":[]}', baseRev: 4, at: 'T' })).toBe(true);
    expect(P.readPending(s, 'u1')).toMatchObject({ json: '{"courses":[]}', baseRev: 4 });
    expect(P.readPending(s, 'u2')).toBeNull();
    P.clearPending(s, 'u1');
    expect(P.readPending(s, 'u1')).toBeNull();
  });
  it('remembers which device copy was being moved in, so a later sign-in can tell it apart from newer guest work', () => {
    const s = mem();
    P.writePending(s, 'u1', { json: 'x', baseRev: 0, adoptFp: 'abc' });
    expect(P.readPending(s, 'u1').adoptFp).toBe('abc');
    P.writePending(s, 'u1', { json: 'x', baseRev: 0 });
    expect(P.readPending(s, 'u1').adoptFp).toBeNull();
  });
  it('ignores damaged or foreign entries', () => {
    const s = mem();
    s.setItem(P.pendingKey('u1'), '{not json'); expect(P.readPending(s, 'u1')).toBeNull();
    s.setItem(P.pendingKey('u1'), JSON.stringify({ v: 1, uid: 'someone-else', json: 'x', baseRev: 1 })); expect(P.readPending(s, 'u1')).toBeNull();
    s.setItem(P.pendingKey('u1'), JSON.stringify({ v: 1, uid: 'u1', json: 'x', baseRev: 'one' })); expect(P.readPending(s, 'u1')).toBeNull();
  });
  it('reports failure to keep (storage full) rather than pretending', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem() {} };
    expect(P.writePending(full, 'u1', { json: 'x', baseRev: 0 })).toBe(false);
  });
  it.each([
    [null, { rev: 3, json: 'a' }, 'none'],
    [{ json: 'a', baseRev: 2 }, { rev: 3, json: 'a' }, 'discard'],       // the account already holds these changes
    [{ json: 'b', baseRev: 3 }, { rev: 3, json: 'a' }, 'restore'],       // nothing changed there since
    [{ json: 'b', baseRev: 2 }, { rev: 3, json: 'a' }, 'conflict'],      // the account moved on: never choose silently
    [{ json: 'b', baseRev: 0 }, { rev: 0, json: null }, 'restore'],      // a new account
    [{ json: 'b', baseRev: 0 }, { rev: 2, json: 'a' }, 'conflict']
  ])('planRecovery(%j, %j) -> %s', (pending, cloud, action) => {
    expect(P.planRecovery(pending, cloud).action).toBe(action);
  });
  it('end to end: a tab closed with an unconfirmed edit offers it back after reconnecting, and saves it once', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [course('c1', '')] }, 5);
    const a = makeDevice(cloud, 'A'); await a.load();
    cloud.setReachable(false);
    a.edit(s => { s.courses[0].grade = 'A'; });
    await tick(600);
    expect(a.queue.hasUnsaved()).toBe(true);
    P.writePending(a.storage, 'u1', { json: JSON.stringify(a.state), baseRev: a.baseRev });   // what the page does when it is hidden or closed
    // --- new page, network back ---
    cloud.setReachable(true);
    const a2 = makeDevice(cloud, 'A2'); a2.storage = a.storage; await a2.load();
    const plan = P.planRecovery(P.readPending(a2.storage, 'u1'), { rev: a2.baseRev, json: cloud.get('users/u1').data });
    expect(plan.action).toBe('restore');
    a2.state = JSON.parse(P.readPending(a2.storage, 'u1').json); a2.queue.markDirty(); await tick(600);
    expect(a2.statuses.at(-1)).toBe('saved');
    expect(JSON.parse(cloud.get('users/u1').data).courses[0].grade).toBe('A');
    expect(cloud.get('users/u1').rev).toBe(6);
  });
  it('a edit that was never stored anywhere is not recoverable, and nothing pretends otherwise', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [course('c1', '')] });
    const a = makeDevice(cloud, 'A'); await a.load();
    cloud.setReachable(false);
    a.edit(s => { s.courses[0].grade = 'A'; });     // page closed before anything was kept: no pending entry, no server write
    const a2 = makeDevice(cloud, 'A2'); a2.storage = a.storage; cloud.setReachable(true); await a2.load();
    expect(P.planRecovery(P.readPending(a2.storage, 'u1'), { rev: a2.baseRev, json: cloud.get('users/u1').data }).action).toBe('none');
    expect(a2.state.courses[0].grade).toBe('');
  });
});

describe('moving records from this device into an account', () => {
  it('fingerprints are stable and tell different text apart', () => {
    expect(P.fingerprint('abc')).toBe(P.fingerprint('abc'));
    expect(P.fingerprint('abc')).not.toBe(P.fingerprint('abd'));
    expect(P.fingerprint('')).toHaveLength(16);
    expect(P.fingerprint('{"courses":[1]}')).not.toBe(P.fingerprint('{"courses":[2]}'));
  });
  it('an interrupted move (server confirmed, device copy not yet removed) is recognised and not duplicated', () => {
    expect(P.planGuestTransfer({ cloudKind: 'ok', hasWork: true, alreadyAdopted: true })).toBe('already-synced');
  });
  it('an edited device copy, or a different one, is still kept separate', () => {
    expect(P.planGuestTransfer({ cloudKind: 'ok', hasWork: true, alreadyAdopted: false })).toBe('keep-separate');
  });
  it('end to end: confirm, "crash" before the device copy is removed, sign in again: no second copy is made', async () => {
    const cloud = makeCloud();
    const guestRaw = JSON.stringify({ courses: [course('g1')] });
    const fp = P.fingerprint(guestRaw);
    await cloud.runTransaction(tx => P.commitWithRevision(tx, cloud.ref('users/u1'), { json: guestRaw, nextReminderAt: null, adoptedFp: fp }, { baseRev: 0, writerId: 'A', nowIso: 'T', schemaVersion: 3, deleteField: DEL }));
    const doc = cloud.get('users/u1');
    const plan = P.planGuestTransfer({ cloudKind: P.classifyCloudDoc(true, doc.data).kind, hasWork: true, alreadyAdopted: doc.adoptedGuestFp === P.fingerprint(guestRaw) });
    expect(plan).toBe('already-synced');
    expect(JSON.parse(doc.data).courses).toHaveLength(1);
  });
  it('a move that never reached the server leaves the device copy in place and is attempted again', async () => {
    const cloud = makeCloud(); cloud.setReachable(false);
    await expect(cloud.runTransaction(tx => P.commitWithRevision(tx, cloud.ref('users/u1'), { json: '{"courses":[]}', nextReminderAt: null }, { baseRev: 0, writerId: 'A', nowIso: 'T', schemaVersion: 3, deleteField: DEL }))).rejects.toMatchObject({ code: 'unavailable' });
    cloud.setReachable(true);
    const found = P.classifyCloudDoc(!!cloud.get('users/u1'), undefined);
    expect(P.planGuestTransfer({ cloudKind: found.kind, hasWork: true })).toBe('adopt');
  });
});

describe('switching accounts and signing out', () => {
  it('nothing queued for one account can be written after a reset (sign-out / account switch)', async () => {
    const cloud = makeCloud(); seed(cloud, { courses: [] });
    const a = makeDevice(cloud, 'A'); await a.load();
    a.edit(s => s.courses.push(course('x')));
    a.queue.reset();
    await tick(2000);
    expect(cloud.writes).toBe(0);
  });
  it('a late answer from the previous account does not mark the next account as saved', async () => {
    let release; const slow = new Promise(r => { release = r; });
    const statuses = [];
    const q = P.makeSaveQueue({ getSnapshot: () => ({ uid: 'u', json: 'j' }), write: () => slow, onStatus: s => statuses.push(s) });
    q.markDirty(); await tick(600);
    q.reset();
    statuses.length = 0;
    release(); await tick(0);
    expect(statuses).not.toContain('saved');
  });
});
