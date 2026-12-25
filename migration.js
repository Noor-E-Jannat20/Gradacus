/* ======================================================================
   Gradacus: review and import of records saved on this device into an account that already has records (Cycle 14).
   DOM layer. All decisions live in migration-core.js (window.GradacusMigration), which has its own tests.

   Flow: Review (what is where, choose) -> Confirm (the exact changes) -> Saving (waits for the server's confirmation) -> Done.
   Safety:
   - The device copy (localStorage 'gradacus-guest-state') is never modified by an import. It is removed only if the student
     asks for that, after the import is confirmed, and after being offered a download.
   - Before an import is applied the account's current records are kept on this device ('gradacus-premigration:<uid>')
     and can be downloaded from the result screen.
   - The import is written through the normal save queue, so an interrupted save is kept as an unconfirmed copy and restored
     by the existing recovery path. Repeating an import changes nothing (rows already present are "same").
   Uses app.js globals the same way preferences.js does: state, saveState, saveQueue, isGuest, currentUser, rmOpenModal,
   rmEsc, exportRecords, showToast, normalizeLoadedState.
   ====================================================================== */
(function () {
  'use strict';
  const M = window.GradacusMigration;
  if (!M) return;
  const GUEST_KEY = 'gradacus-guest-state';
  const E = s => (typeof rmEsc === 'function' ? rmEsc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const metaKey = uid => 'gradacus-migration:' + uid;
  const recoveryKey = uid => 'gradacus-premigration:' + uid;

  let modal = null, session = null;

  function readDevice() {
    try {
      const raw = localStorage.getItem(GUEST_KEY); if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.courses)) return null;
      return { raw, fp: window.GradacusPersistence.fingerprint(raw), state: (typeof normalizeLoadedState === 'function' ? normalizeLoadedState(parsed) : parsed) };
    } catch (_) { return null; }
  }
  const readMeta = uid => { try { return JSON.parse(localStorage.getItem(metaKey(uid)) || 'null') || {}; } catch (_) { return {}; } };
  const writeMeta = (uid, patch) => { try { localStorage.setItem(metaKey(uid), JSON.stringify(Object.assign(readMeta(uid), patch))); } catch (_) { /* storage full or blocked: only the reminder is lost */ } };
  const signedIn = () => typeof currentUser !== 'undefined' && currentUser && typeof isGuest !== 'undefined' && !isGuest && typeof stateLoaded !== 'undefined' && stateLoaded;
  const has = d => d && d.state && Array.isArray(d.state.courses) && d.state.courses.length > 0;

  /* ---------- wording (calm, plain, no pressure) ---------- */
  const AREA = { planner: 'Your roadmap plan', deadlines: 'Your deadlines', prior: 'Your previous CGPA and credits', profile: 'Your profile', preferences: 'Your preferences' };
  const cr = n => (n == null || n === '' ? '' : n + ' cr');
  const rowText = r => [cr(r.credits), r.grade || 'no grade'].filter(Boolean).join(' · ');
  const rowsText = rows => rows.map(rowText).join('; ');
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  function summaryTable(an) {
    const a = an.account, d = an.device;
    const line = (k, x, y) => `<tr><th scope="row">${k}</th><td>${E(x)}</td><td>${E(y)}</td></tr>`;
    const prior = s => (s.priorCgpa === null && s.priorCredits === null) ? 'None entered' : `${s.priorCgpa === null ? '–' : s.priorCgpa} / ${s.priorCredits === null ? '–' : s.priorCredits} cr`;
    return `<table class="mig-sum"><caption class="sr-only">What is saved in your account and on this device</caption>
      <thead><tr><th scope="col"><span class="sr-only">Record</span></th><th scope="col">Your account</th><th scope="col">This device</th></tr></thead><tbody>
      ${line('Course records', a.courseRecords, d.courseRecords)}${line('Different course codes', a.courseCodes, d.courseCodes)}
      ${line('Semesters with planned courses', a.plannedSemesters, d.plannedSemesters)}${line('Deadlines', a.deadlines, d.deadlines)}
      ${line('Previous CGPA / credits', prior(a), prior(d))}</tbody></table>`;
  }

  function reviewBody(an, sel) {
    const news = an.courses.filter(c => c.status === 'new'), diffs = an.courses.filter(c => c.status === 'different'), same = an.courses.filter(c => c.status === 'same');
    let h = `<p>You used Gradacus on this device before signing in, and your account already has its own records. <b>Nothing has been changed.</b> Choose what, if anything, to add to your account. Course codes are matched exactly, so two different codes are never treated as the same course.</p>${summaryTable(an)}`;
    h += `<fieldset class="mig-grp"><legend>Courses on this device that are not in your account (${news.length})</legend>`;
    h += news.length ? news.map(c => `<label class="mig-row"><input type="checkbox" name="mig-new" value="${E(c.code)}"${sel[c.code] === 'import' ? ' checked' : ''}>
        <span><b>${E(c.code)}</b><small>${E(rowsText(c.deviceRows))}</small></span></label>`).join('') : '<p class="mig-none">None.</p>';
    h += `</fieldset>`;
    h += `<fieldset class="mig-grp"><legend>In both, but not the same (${diffs.length})</legend>`;
    h += diffs.length ? `<p class="mig-hint">Your account's record stays unless you choose the device's. Choosing the device's replaces the account's record for that code.</p>` + diffs.map(c => {
      const cur = sel[c.code] === 'replace' ? 'replace' : 'keep';
      return `<div class="mig-conf" role="radiogroup" aria-label="${E(c.code)}"><b>${E(c.code)}</b>
        <label class="mig-row"><input type="radio" name="mig-d-${E(c.code)}" value="keep"${cur === 'keep' ? ' checked' : ''}><span>Keep my account's record<small>${E(rowsText(c.accountRows))}</small></span></label>
        <label class="mig-row"><input type="radio" name="mig-d-${E(c.code)}" value="replace"${cur === 'replace' ? ' checked' : ''}${c.canReplace ? '' : ' disabled'}><span>Use this device's record<small>${E(rowsText(c.deviceRows))}${c.canReplace ? '' : ' (not offered: another course in your account is linked to this one)'}</small></span></label></div>`;
    }).join('') : '<p class="mig-none">None.</p>';
    h += `</fieldset>`;
    h += `<details class="mig-same"><summary>Already in your account (${same.length})</summary>${same.length ? `<p>${same.map(c => E(c.code)).join(', ')}</p>` : '<p class="mig-none">None.</p>'}</details>`;
    if (an.notMerged.length) h += `<div class="mig-note"><b>Not part of this import</b><p>${an.notMerged.map(k => E(AREA[k])).join(', ')} on this device cannot be added safely, because they depend on each other and on your account's own versions. Your account keeps its own. They stay on this device and you can download them any time.</p></div>`;
    return h;
  }

  function selectionFrom(root, an) {
    const sel = {};
    root.querySelectorAll('input[name="mig-new"]:checked').forEach(i => { sel[i.value] = 'import'; });
    an.courses.filter(c => c.status === 'different').forEach(c => {
      const r = root.querySelector('input[name="mig-d-' + (window.CSS && CSS.escape ? CSS.escape(c.code) : c.code) + '"]:checked'); if (r && r.value === 'replace') sel[c.code] = 'replace';
    });
    return sel;
  }

  function setStep(title, body, footer, focus) {
    if (!modal) return;
    modal.el.querySelector('.rm-mhead h3').textContent = title;
    modal.el.querySelector('.rm-mbody').innerHTML = body;
    let f = modal.el.querySelector('.rm-mfoot');
    if (!f) { f = document.createElement('div'); f.className = 'rm-mfoot'; modal.el.querySelector('.rm-mbox').appendChild(f); }
    f.innerHTML = footer;
    modal.el.querySelector('.rm-mbody').scrollTop = 0;
    const el = (focus && modal.el.querySelector(focus)) || modal.el.querySelector('.rm-mbody [tabindex="-1"]') || modal.el.querySelector('button:not([disabled])');
    if (el) setTimeout(() => el.focus(), 0);
  }

  function renderReview() {
    const dev = readDevice(); if (!dev) { setStep('Records saved on this device', '<p>There is no copy of records saved on this device any more.</p>', '<button type="button" class="btn small" data-mig="close">Close</button>'); return; }
    session.dev = dev; session.an = M.analyse(state, dev.state);
    const sel = session.sel || (session.sel = M.defaultSelection(session.an));
    const importable = session.an.counts.new + session.an.counts.different;
    const body = reviewBody(session.an, sel);
    const foot = importable
      ? `<button type="button" class="btn small ghost" data-mig="later">Keep separate for now</button><button type="button" class="btn small" data-mig="review">Review changes</button>`
      : `<button type="button" class="btn small ghost" data-mig="close">Close</button><button type="button" class="btn small ghost" data-mig="remove-ask">Remove the device copy…</button>`;
    const intro = importable ? '' : '<p class="mig-done" tabindex="-1"><b>Everything on this device that can be imported is already in your account.</b></p>';
    setStep('Records saved on this device', '<div class="mig-top" tabindex="-1"></div>' + intro + body, foot, importable ? '.mig-top' : '.mig-done');
  }

  function renderConfirm(plan) {
    const add = plan.changes.filter(c => c.kind === 'add'), rep = plan.changes.filter(c => c.kind === 'replace');
    let h = `<p tabindex="-1" class="mig-top">Here is exactly what will change in your account.</p>`;
    if (add.length) h += `<h4>Added (${plural(add.length, 'course', 'courses')})</h4><ul class="mig-list">${add.map(c => `<li><b>${E(c.code)}</b> · ${E(rowsText(c.added))}</li>`).join('')}</ul>`;
    if (rep.length) h += `<h4>Replaced (${plural(rep.length, 'course', 'courses')})</h4><ul class="mig-list">${rep.map(c => `<li><b>${E(c.code)}</b> · account's ${E(rowsText(c.removed))} becomes ${E(rowsText(c.added))}</li>`).join('')}</ul>`;
    h += `<p>Everything else in your account stays as it is. Before anything changes, a recovery copy of your current account records is kept on this device. The copy of your records on this device is not changed.</p>`;
    setStep('Confirm what will change', h, `<button type="button" class="btn small ghost" data-mig="back">Back</button><button type="button" class="btn small" data-mig="apply">Add to my account</button>`, '.mig-top');
  }

  function renderResult(status) {
    const p = session.plan, a = p.changes.filter(c => c.kind === 'add').length, r = p.changes.filter(c => c.kind === 'replace').length;
    const parts = [a ? plural(a, 'course added', 'courses added') : '', r ? plural(r, 'course replaced', 'courses replaced') : ''].filter(Boolean).join(', ');
    const head = status === 'saved' ? `<p tabindex="-1" class="mig-top" role="status"><b>Saved to your account.</b> ${E(parts)}.</p>`
      : `<p tabindex="-1" class="mig-top" role="status"><b>Saving to your account…</b> ${E(parts)}. If the connection drops, the changes are kept on this device and sent when it returns.</p>`;
    const body = head + `<p>The copy of your records that was saved on this device has not been touched.</p>`
      + `<p><button type="button" class="btn small ghost" data-mig="dl-before">Download my account records from before the import</button></p>`
      + (status === 'saved' ? `<p><button type="button" class="btn small ghost" data-mig="remove-ask">Remove the device copy…</button></p>` : '');
    setStep('Records saved on this device', body, `<button type="button" class="btn small" data-mig="close">Close</button>`, '.mig-top');
  }

  function renderRemoveAsk() {
    const an = session.an || M.analyse(state, (readDevice() || { state: {} }).state);
    const lose = an.notMerged.length ? `<p><b>Not everything on this device is in your account.</b> ${an.notMerged.map(k => E(AREA[k])).join(', ')} exist only in the device copy. Removing it deletes them. Download the copy first if you want to keep them.</p>` : '<p>Everything in it that can be imported is already in your account.</p>';
    setStep('Remove the copy on this device?', `<p tabindex="-1" class="mig-top">This removes the records stored in this browser from before you signed in. This cannot be undone.</p>${lose}
      <p><button type="button" class="btn small ghost" data-mig="dl-device">Download the device copy first</button></p>`,
      `<button type="button" class="btn small" data-mig="close">Keep it</button><button type="button" class="btn small ghost" data-mig="remove">Yes, remove it</button>`, '.mig-top');
  }

  /* ---------- actions ---------- */
  function apply() {
    const uid = currentUser.uid, dev = session.dev || readDevice();
    if (!dev || !signedIn()) { showToast('Your records could not be changed just now. Nothing was changed.'); return; }
    const before = JSON.parse(JSON.stringify(state));
    const plan = M.buildImport(before, dev.state, session.sel, () => (crypto.randomUUID ? crypto.randomUUID() : 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2)));
    if (!plan.changes.length) { renderResult('saved'); session.plan = plan; return; }
    // Refuse a result that is less valid than what the account has now (uses the existing integrity checks, no new rules).
    const bad = window.GradacusIntegrity.inspectState(plan.state).length > window.GradacusIntegrity.inspectState(before).length;
    if (bad) { setStep('Nothing was changed', '<p tabindex="-1" class="mig-top">Adding these records would leave your account with records that cannot be used, so nothing was changed. You can download the device copy from Settings and add the courses by hand.</p>', '<button type="button" class="btn small" data-mig="close">Close</button>', '.mig-top'); return; }
    try { localStorage.setItem(recoveryKey(uid), JSON.stringify(M.recoveryRecord(before, new Date().toISOString()))); } catch (_) { /* recovery copy could not be stored: the download below still works from memory */ }
    session.before = JSON.stringify(before); session.plan = plan;
    state.courses = plan.state.courses;
    if (plan.state.customCourses) state.customCourses = plan.state.customCourses;
    if (typeof render === 'function') render();
    if (typeof renderPlanner === 'function') renderPlanner();
    if (window.dlRender) window.dlRender();
    saveState();
    const target = saveQueue.version(), off = saveQueue.onSaved(v => {
      if (v >= target) { off(); writeMeta(uid, { importedFp: dev.fp, importedAt: new Date().toISOString(), added: plan.changes.filter(c => c.kind === 'add').length, replaced: plan.changes.filter(c => c.kind === 'replace').length });
        if (modal && session) renderResult('saved'); else showToast('Your records from this device were saved to your account.'); }
    });
    renderResult('saving');
  }

  function open(opts) {
    if (!signedIn() || typeof rmOpenModal !== 'function') return false;
    const dev = readDevice(); if (!has(dev)) return false;
    if (modal) return true;
    session = { fp: dev.fp, uid: currentUser.uid, auto: !!(opts && opts.auto) };
    modal = rmOpenModal({ title: 'Records saved on this device', body: '', footer: '<span></span>', wide: true });
    const el = modal.el, origClose = modal.close;
    // Escape and a click outside call modal.close(); the X button keeps its own reference to the original close, so it needs its own hook.
    // Both paths run the same idempotent cleanup. Closing early remembers this device copy as "reviewed" so it is not offered again unasked.
    function cleanup() {
      if (!session) return;
      if (!session.finished && !readMeta(session.uid).importedFp) writeMeta(session.uid, { reviewedFp: session.fp });
      modal = null; session = null;
    }
    modal.close = function () { cleanup(); origClose(); };
    el.querySelector('[data-x]').addEventListener('click', cleanup);
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    renderReview();
    return true;
  }

  function onChange(e) { if (session && session.an && e.target.name && e.target.name.indexOf('mig-') === 0) session.sel = selectionFrom(modal.el, session.an); }
  function onClick(e) {
    const b = e.target.closest('[data-mig]'); if (!b || !session) return;
    const act = b.dataset.mig;
    if (act === 'review') {
      session.sel = selectionFrom(modal.el, session.an);
      const plan = M.buildImport(state, session.dev.state, session.sel, () => 'preview');
      if (!plan.changes.length) { showToast('Nothing is selected, so nothing would change.'); return; }
      session.plan = plan; renderConfirm(plan);
    }
    else if (act === 'back') renderReview();
    else if (act === 'apply') apply();
    else if (act === 'later' || act === 'close') { if (act === 'close') session.finished = true; modal.close(); }
    else if (act === 'dl-before') exportRecords('account-before-import', session.before || (localStorage.getItem(recoveryKey(session.uid)) ? JSON.parse(localStorage.getItem(recoveryKey(session.uid))).json : null));
    else if (act === 'dl-device') { const d = readDevice(); if (d) exportRecords('this-device-copy', d.raw); }
    else if (act === 'remove-ask') renderRemoveAsk();
    else if (act === 'remove') {
      try { localStorage.removeItem(GUEST_KEY); if (typeof lastGuestWrite !== 'undefined') lastGuestWrite = null; } catch (_) { /* nothing more to do */ }
      session.finished = true; modal.close(); showToast('The copy on this device was removed. Your account keeps everything you imported.');
      document.querySelectorAll('.mig-entry').forEach(n => n.remove());
    }
  }

  /* ---------- entry points ---------- */
  // After sign-in, when the account already had records and a device copy exists. Opens once per device copy; later it is
  // offered from Settings only, so it never nags.
  function offer(opts) {
    if (!signedIn()) return false;
    const dev = readDevice(); if (!has(dev)) return false;
    const meta = readMeta(currentUser.uid);
    if (meta.reviewedFp === dev.fp || meta.importedFp === dev.fp) return false;
    return open({ auto: true });
  }

  // A short block for Settings → Your data, shown only when there is something to review.
  function settingsHtml() {
    if (!signedIn()) return '';
    const dev = readDevice(); if (!has(dev)) return '';
    const an = M.analyse(state, dev.state), n = an.counts.new + an.counts.different;
    return `<div class="mig-entry"><h4>Records saved on this device</h4>
      <p class="px-hint">${n ? `${plural(an.counts.new, 'course on this device is', 'courses on this device are')} not in your account${an.counts.different ? `, and ${an.counts.different} differ` : ''}. Nothing is added unless you choose it.` : 'Everything on this device that can be imported is already in your account.'}</p>
      <button type="button" class="btn small ghost" data-mig-open>${n ? 'Review records from this device' : 'View the device copy'}</button></div>`;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-mig-open]'); if (!b) return;
    if (typeof window.dlCloseModal === 'function') window.dlCloseModal();
    open({ auto: false });
  });

  window.gradacusMigration = { offer, open, settingsHtml };
})();
