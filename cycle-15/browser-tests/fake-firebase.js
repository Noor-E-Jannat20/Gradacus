/* A stand-in for the Firebase compat SDK, used ONLY by the browser tests. It lives in localStorage so two tabs behave like two
   devices sharing one cloud, and it enforces the same revision rule as firestore.rules. Test hooks: localStorage.__fake_ctl. */
(function () {
  const CK = '__fake_cloud', AK = '__fake_auth', LK = '__fake_ctl';
  const load = () => JSON.parse(localStorage.getItem(CK) || '{"docs":{},"users":{},"writes":0}');
  const save = c => localStorage.setItem(CK, JSON.stringify(c));
  const ctl = () => JSON.parse(localStorage.getItem(LK) || '{}');
  const setCtl = o => localStorage.setItem(LK, JSON.stringify(Object.assign(ctl(), o)));
  const err = (code, msg) => Object.assign(new Error(msg || code), { code });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const DEL = { __delete: true };
  const listeners = [];
  let current = JSON.parse(sessionStorage.getItem(AK) || 'null');
  const emit = () => listeners.forEach(f => f(current));
  const setUser = u => { current = u; if (u) sessionStorage.setItem(AK, JSON.stringify(u)); else sessionStorage.removeItem(AK); };
  const userObj = () => current && ({
    uid: current.uid, email: current.email,
    getIdToken: async () => { if (ctl().failAuth) throw err('auth/user-token-expired'); return 'tok'; },
    reauthenticateWithCredential: async cred => { await wait(20); const c = load(); const u = c.users[current.email]; if (!u || u.password !== cred.p) throw err('auth/wrong-password'); },
    delete: async () => { await wait(20); const c = load(); delete c.users[current.email]; save(c); setUser(null); emit(); }
  });
  const auth = {
    setPersistence: async () => {},
    get currentUser() { return userObj(); },
    onAuthStateChanged(cb) { listeners.push(cb); setTimeout(() => cb(userObj()), 0); },
    async signInWithEmailAndPassword(email, pw) { await wait(30); const c = load(); const u = c.users[email]; if (!u || u.password !== pw) throw err('auth/invalid-credential'); setUser({ uid: u.uid, email }); emit(); },
    async createUserWithEmailAndPassword(email, pw) { await wait(30); const c = load(); if (c.users[email]) throw err('auth/email-already-in-use'); const uid = 'uid-' + Object.keys(c.users).length + '-' + email.split('@')[0]; c.users[email] = { uid, password: pw }; save(c); setUser({ uid, email }); emit(); },
    async signOut() { setUser(null); emit(); },
    async sendPasswordResetEmail() {}
  };
  const guard = async () => {
    await wait(10);
    const k = ctl();
    if (k.offline) throw err('unavailable', 'client is offline');
    if (k.failAuth) throw err('permission-denied');
  };
  const snap = (id, d) => ({ id, exists: !!d, data: () => d ? JSON.parse(JSON.stringify(d)) : undefined });
  const merge = (cur, data, isMerge) => { const n = isMerge && cur ? Object.assign({}, cur) : {}; Object.keys(data).forEach(k => { if (data[k] && data[k].__delete) delete n[k]; else n[k] = data[k]; }); return n; };
  // the rules: first write rev 1, then exactly +1, only known fields
  const allowed = ['data', 'rev', 'updatedAt', 'writerId', 'schemaVersion', 'nextReminderAt', 'adoptedGuestFp'];
  function ruleCheck(cur, next, data) {
    const keys = Object.keys(data).filter(k => allowed.indexOf(k) === -1);
    if (keys.length) throw err('permission-denied', 'unknown field');
    if (typeof next.data !== 'string' || !next.data.length || next.data.length > 900000) throw err('permission-denied', 'bad data');
    const prev = cur && Number.isInteger(cur.rev) ? cur.rev : 0;
    if (next.rev !== prev + 1) throw err('permission-denied', 'revision must be ' + (prev + 1) + ', was ' + next.rev);
  }
  const col = {
    doc(uid) {
      const key = 'users/' + uid;
      return {
        path: key,
        async get() { await guard(); const c = load(); return snap(uid, c.docs[key]); },
        async set(data, o) { await guard(); const c = load(); const next = merge(c.docs[key], data, o && o.merge); ruleCheck(c.docs[key], next, data); c.docs[key] = next; c.writes++; save(c); },
        async delete() { await guard(); const c = load(); delete c.docs[key]; c.writes++; save(c); }
      };
    }
  };
  const db = {
    collection: () => col,
    async runTransaction(fn) {
      for (let a = 0; a < 5; a++) {
        await guard();
        const seen = {}, pend = [];
        const tx = {
          async get(ref) { await wait(5); const c = load(); seen[ref.path] = JSON.stringify(c.docs[ref.path] || null); return snap(ref.path, c.docs[ref.path]); },
          set(ref, data, o) { pend.push({ ref, data, merge: !!(o && o.merge) }); }
        };
        const result = await fn(tx);
        const c = load();
        if (Object.keys(seen).some(p => seen[p] !== JSON.stringify(c.docs[p] || null))) continue;
        pend.forEach(w => { const next = merge(c.docs[w.ref.path], w.data, w.merge); ruleCheck(c.docs[w.ref.path], next, w.data); c.docs[w.ref.path] = next; c.writes++; });
        save(c);
        const k = ctl();
        if (k.loseAnswers > 0) { setCtl({ loseAnswers: k.loseAnswers - 1 }); throw err('deadline-exceeded'); }
        return result;
      }
      throw err('aborted');
    }
  };
  window.firebase = {
    apps: [], initializeApp() { this.apps.push(1); },
    auth: Object.assign(() => auth, { Auth: { Persistence: { SESSION: 'session' } }, EmailAuthProvider: { credential: (e, p) => ({ e, p }) } }),
    firestore: Object.assign(() => db, { FieldValue: { delete: () => DEL } })
  };
  window.__fake = { setCtl, load, save, emitSignedOut() { setUser(null); emit(); } };
})();
