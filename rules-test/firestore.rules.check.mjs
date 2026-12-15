// Firestore security-rules tests. They need the Firestore emulator, so they are NOT part of `npm test`.
//   npm run test:rules        (starts the emulator, runs this file, stops the emulator; needs Java 11+)
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, collection, getDocs, updateDoc } from 'firebase/firestore';

let env;
const good = (rev, extra = {}) => ({ data: '{"courses":[]}', rev, updatedAt: '2027-01-01T00:00:00.000Z', writerId: 'w1', schemaVersion: 3, ...extra });
const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const seed = (uid, data) => env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'users', uid), data); });

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-gradacus', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

describe('who may touch an account document', () => {
  it('signed-out visitors can neither read nor write', async () => {
    await seed('alice', good(1));
    await assertFails(getDoc(doc(anon(), 'users', 'alice')));
    await assertFails(setDoc(doc(anon(), 'users', 'alice'), good(2)));
    await assertFails(deleteDoc(doc(anon(), 'users', 'alice')));
  });
  it('another signed-in user cannot read, write or delete it', async () => {
    await seed('alice', good(1));
    await assertFails(getDoc(doc(as('bob'), 'users', 'alice')));
    await assertFails(setDoc(doc(as('bob'), 'users', 'alice'), good(2)));
    await assertFails(deleteDoc(doc(as('bob'), 'users', 'alice')));
    await assertFails(setDoc(doc(as('bob'), 'users', 'bob2'), good(1)));   // only your own uid
  });
  it('the owner can read it', async () => {
    await seed('alice', good(1));
    await assertSucceeds(getDoc(doc(as('alice'), 'users', 'alice')));
  });
  it('nobody can list accounts', async () => {
    await seed('alice', good(1));
    await assertFails(getDocs(collection(as('alice'), 'users')));
  });
  it('the reminder bookkeeping is closed to every client, even the owner', async () => {
    await assertFails(getDoc(doc(as('alice'), 'users', 'alice', 'reminderLog', 'x')));
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice', 'reminderLog', 'x'), { a: 1 }));
  });
  it('any other path is closed', async () => {
    await assertFails(setDoc(doc(as('alice'), 'notes', 'n1'), { a: 1 }));
    await assertFails(getDoc(doc(as('alice'), 'notes', 'n1')));
  });
});

describe('no silent overwrite: the server enforces the revision', () => {
  it('a new account document must start at revision 1', async () => {
    await assertSucceeds(setDoc(doc(as('alice'), 'users', 'alice'), good(1)));
  });
  it('a new document cannot start at any other revision', async () => {
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(2)));
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(0)));
  });
  it('a save of revision n+1 over revision n succeeds', async () => {
    await seed('alice', good(4));
    await assertSucceeds(setDoc(doc(as('alice'), 'users', 'alice'), good(5), { merge: true }));
  });
  it('a save that repeats the stored revision is refused (the stale-copy overwrite)', async () => {
    await seed('alice', good(4));
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(4, { data: '{"courses":[1]}' }), { merge: true }));
  });
  it('a save that skips or lowers the revision is refused', async () => {
    await seed('alice', good(4));
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(6), { merge: true }));
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(3), { merge: true }));
  });
  it('an older app version that writes without a revision cannot overwrite a revisioned document', async () => {
    await seed('alice', good(4));
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), { data: '{"courses":[]}', nextReminderAt: 5 }, { merge: true }));
  });
  it('a document saved before revisions existed accepts its first revisioned save as revision 1', async () => {
    await seed('alice', { data: '{"courses":[]}' });
    await assertSucceeds(setDoc(doc(as('alice'), 'users', 'alice'), good(1), { merge: true }));
  });
  it('a reminder-index-only document (no records yet) accepts a first save', async () => {
    await seed('alice', { nextReminderAt: 123 });
    await assertSucceeds(setDoc(doc(as('alice'), 'users', 'alice'), good(1), { merge: true }));
  });
});

describe('only well-formed records are stored', () => {
  it('rejects unknown fields on create and on update', async () => {
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(1, { isAdmin: true })));
    await seed('alice', good(1));
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(2, { role: 'x' }), { merge: true }));
  });
  it('rejects records that are not a string, are empty, or are too large', async () => {
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(1, { data: { courses: [] } })));
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(1, { data: '' })));
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(1, { data: 'x'.repeat(900001) })));
    await assertSucceeds(setDoc(doc(as('alice'), 'users', 'alice'), good(1, { data: 'x'.repeat(900000) })));
  });
  it('rejects wrongly typed metadata', async () => {
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(1, { rev: '1' })));
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(1, { schemaVersion: 'three' })));
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(1, { nextReminderAt: 'soon' })));
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(1, { writerId: 'w'.repeat(101) })));
    await assertFails(setDoc(doc(as('alice'), 'users', 'alice'), good(1, { adoptedGuestFp: 'f'.repeat(33) })));
  });
  it('accepts the reminder index and the adoption marker', async () => {
    await assertSucceeds(setDoc(doc(as('alice'), 'users', 'alice'), good(1, { nextReminderAt: 1800000000000, adoptedGuestFp: 'abcdef0123456789' })));
  });
});

describe('account deletion', () => {
  it('the owner can delete their own records document, and nobody else can', async () => {
    await seed('alice', good(3));
    await assertFails(deleteDoc(doc(as('bob'), 'users', 'alice')));
    await assertSucceeds(deleteDoc(doc(as('alice'), 'users', 'alice')));
  });
});
