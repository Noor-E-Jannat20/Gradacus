/* ======================================================================
   Gradacus: welcoming onboarding, personal profile editor and personalisation.

   Loaded BEFORE app.js (so the hooks below exist before the sign-in listener can fire); it only touches the
   app's own state and helpers (state, saveState, render, renderPlanner, gotoPage, showToast, rmOpenModal,
   syncCoursesToProgram, ...) when one of its functions is called, which is always after app.js has run.
   It is wired in through a few small hooks in app.js: gradacusProfile.prepare / enter / hide / refresh.
   Pure logic (validation, who sees onboarding, display helpers) lives in profile-core.js.
   ====================================================================== */
(function () {
  'use strict';
  const Core = window.GradacusProfileCore;
  if (!Core) { console.error('profile-core.js did not load; onboarding is disabled.'); return; }
  const Voice = window.GradacusVoice;   // shared wording (brand-voice.js loads first)
  if (!Voice) { console.error('brand-voice.js did not load; onboarding is disabled.'); return; }

  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = Core.STATUS;
  const nowYear = () => new Date().getFullYear();

  let pendingAction = 'none';   // decided in prepare(), acted on in enter()
  let nudgeOpen = false;        // existing user without a profile: show the dismissible invitation
  let ob = null;                // the running onboarding session, or null

  /* ---------- profile storage (inside the existing app state) ---------- */
  const profile = () => Core.sanitizeProfile(state && state.profile);
  function writeProfile(mutate) {
    const p = profile() || Core.newProfile(S.DONE);
    mutate(p);
    p.onboarding.updatedAt = new Date().toISOString();
    state.profile = p;
  }
  const displayName = () => (profile() || {}).preferredName || '';

  /* ---------- applying the details to the fields the app already uses ---------- */
  function applyEssentials(v, opts) {
    const before = state.program;
    const info = Core.programInfo(v.program);
    let sync = null;
    state.program = info.value;
    state.planner.program = info.planner;
    if (before !== info.value) sync = syncCoursesToProgram(before, info.value);   // only touches untouched default courses
    state.planner.currentSemester = v.semester;
    if (opts && opts.fresh && !Core.hasRealRecords(state)) {
      // a brand-new roadmap has not been touched yet: let it start from the semester just given
      state.planner.semesters = [];
      state.planner.roadmapSeeded = false;
      state.planner.activeSemesterId = null;
    }
    return sync;
  }

  function applyRecords(choice) {
    if (Core.hasRealRecords(state)) return;                      // never alter records the student already has
    if (choice === 'manual') {
      const defaults = new Set(defaultCourseCodesForProgram(state.program));
      state.courses = state.courses.filter(c => c.grade || !c.included || c.replaced || c.repeatOf || !defaults.has(c.code));
    } else {
      loadDefaultCoursesForProgram(state.program);
    }
  }

  /* ---------- shared form helpers ---------- */
  const FIELD_IDS = { name: 'Name', program: 'Prog', semester: 'Sem', gradYear: 'Year' };
  function readFields(root) {
    const val = n => { const el = root.querySelector('[name="' + n + '"]'); return el ? el.value : ''; };
    const prog = root.querySelector('input[name="program"]:checked') || root.querySelector('select[name="program"]');
    return { name: val('name'), program: prog ? prog.value : '', semester: val('semester'), gradYear: val('gradYear'), interests: val('interests'), goals: val('goals') };
  }
  function showErrors(root, prefix, errors) {
    let first = null;
    Object.keys(FIELD_IDS).forEach(k => {
      const id = prefix + FIELD_IDS[k], err = root.querySelector('#' + id + 'Err');
      if (!err) return;
      const msg = errors[k];
      err.hidden = !msg; err.textContent = msg || '';
      const ctl = k === 'program' ? root.querySelector('#' + id + 'Group') : root.querySelector('#' + id);
      if (ctl) { if (msg) ctl.setAttribute('aria-invalid', 'true'); else ctl.removeAttribute('aria-invalid'); }
      if (msg && !first) first = k === 'program' ? (root.querySelector('input[name="program"]') || ctl) : ctl;
    });
    if (first) first.focus();
  }
  // Cycle 7: moving Back used to rebuild the previous screen from the last SUBMITTED values, so anything typed
  // since was lost. Read the visible form into the draft before leaving a screen.
  function rememberDraft() {
    if (!ob) return;
    const form = $('onboardOverlay') && $('onboardOverlay').querySelector('form[data-form]');
    if (!form) return;
    const f = readFields(form);
    if (form.dataset.form === 's1') { ob.draft.name = f.name; ob.draft.program = f.program || ob.draft.program; ob.draft.semester = f.semester; }
    else if (form.dataset.form === 's2') { const r = form.querySelector('input[name="records"]:checked'); if (r) ob.records = r.value; }
    else if (form.dataset.form === 's3') { ob.draft.gradYear = f.gradYear; ob.draft.interests = f.interests; ob.draft.goals = f.goals; }
  }
  const yearSelect = (prefix, selected, lo) =>
    `<select id="${prefix}Year" name="gradYear"><option value="">Not sure yet</option>${Core.yearOptions(lo).map(y => `<option value="${y}"${selected === y ? ' selected' : ''}>${y}</option>`).join('')}</select>`;

  /* ======================================================================
     Onboarding overlay
     ====================================================================== */
  const STAGE_LABELS = ['Introduce yourself', 'Your records', 'Your direction'];

  function openOverlay(mode) {
    const o = $('onboardOverlay');
    if (!o) return;
    const p = profile();
    ob = {
      mode, stage: 'welcome', records: 'list',
      draft: { name: p ? p.preferredName : '', program: state.program, semester: Number.isInteger(state.planner.currentSemester) ? state.planner.currentSemester : '', gradYear: p && p.gradYear || '', interests: p ? p.interests : '', goals: p ? p.goals : '' }
    };
    o.innerHTML = `<div class="ob-page"><div class="ob-card" role="dialog" aria-modal="true" aria-labelledby="obHeading"><div class="ob-body"></div></div></div>`;
    o.hidden = false;
    document.body.classList.add('ob-open');
    $('appRoot').style.display = 'none';
    $('authOverlay').style.display = 'none';
    go('welcome');
  }

  function closeOverlay() {
    const o = $('onboardOverlay');
    if (o) { o.hidden = true; o.innerHTML = ''; }
    document.body.classList.remove('ob-open');
    ob = null;
  }

  function stepper(n) {
    return `<ol class="ob-steps" aria-label="Setup progress">${STAGE_LABELS.map((l, i) =>
      `<li class="${i + 1 < n ? 'done' : i + 1 === n ? 'on' : ''}"${i + 1 === n ? ' aria-current="step"' : ''}><span class="ob-stepn" aria-hidden="true">${i + 1}</span><span class="ob-stepl"><span class="sr-only">Step ${i + 1} of 3: </span>${l}</span></li>`).join('')}</ol>`;
  }

  function fieldErr(id) { return `<p class="ob-err" id="${id}Err" role="alert" hidden></p>`; }

  function welcomeView() {
    const who = ob.mode === 'user' && currentUser && currentUser.email ? `Signed in as ${esc(currentUser.email)}. ` : '';
    const where = ob.mode === 'guest' ? ' Your records stay on this device.' : '';
    return `<div class="ob-brand" aria-hidden="true">Gradacus</div>
      <h1 class="ob-title" id="obHeading" tabindex="-1">Welcome to Gradacus.</h1>
      <p class="ob-lead">${esc(Voice.PHILOSOPHY.secondary)}</p>
      <p class="ob-desc">Keep track of your courses, understand your academic progress, and plan what comes next. We'll help you get organised, one step at a time.</p>
      <div class="ob-actions">
        <button type="button" class="ob-btn primary" data-ob="start">Set Up My Academic Space</button>
        <button type="button" class="ob-btn ghost" data-ob="explore">Explore Without Setting Up</button>
      </div>
      <p class="ob-note">${who}It takes about a minute. Only the first step is needed, the rest is optional, and you can change everything later.${where}</p>`;
  }

  function stage1View() {
    const d = ob.draft;
    const choices = Core.PROGRAMS.map(p => `<label class="ob-choice"><input type="radio" name="program" value="${p.value}"${String(d.program) === p.value ? ' checked' : ''}><span class="ob-choice-body"><b>${p.short}</b><span>${esc(p.name)}</span><em>${p.credits} credits</em></span></label>`).join('');
    return `${stepper(1)}
      <h2 class="ob-title sm" id="obHeading" tabindex="-1">Introduce yourself.</h2>
      <p class="ob-sub">Three details, and Gradacus becomes yours.</p>
      <form class="ob-form" data-form="s1" novalidate>
        <div class="ob-field">
          <label for="obName">What should we call you?</label>
          <input id="obName" name="name" type="text" maxlength="${Core.LIMITS.name}" autocomplete="given-name" enterkeyhint="next" required aria-describedby="obNameHint obNameErr" value="${esc(d.name)}">
          <p class="ob-hint" id="obNameHint">Your first name or a nickname, whatever feels right.</p>${fieldErr('obName')}
        </div>
        <fieldset class="ob-field" id="obProgGroup" aria-describedby="obProgHint obProgErr">
          <legend>Your degree program</legend>
          <div class="ob-choices">${choices}</div>
          <p class="ob-hint" id="obProgHint">Gradacus currently supports these two BRAC University programs.</p>${fieldErr('obProg')}
        </fieldset>
        <div class="ob-field ob-narrow">
          <label for="obSem">Which semester are you in?</label>
          <input id="obSem" name="semester" type="number" inputmode="numeric" min="1" max="${Core.LIMITS.semesterMax}" step="1" enterkeyhint="done" required aria-describedby="obSemHint obSemErr" value="${esc(d.semester)}">
          <p class="ob-hint" id="obSemHint">Count every semester you have been enrolled in, including this one. You can change it any time.</p>${fieldErr('obSem')}
        </div>
        <div class="ob-actions between">
          <button type="button" class="ob-btn ghost" data-ob="back">Back</button>
          <button type="submit" class="ob-btn primary">Continue</button>
        </div>
      </form>`;
  }

  function stage2View() {
    const info = Core.programInfo(state.program) || Core.PROGRAMS[0];
    const keeps = Core.hasRealRecords(state);
    const graded = state.courses.filter(c => c.grade).length;
    const where = ob.mode === 'guest' ? 'Your records stay on this device.' : 'Your records are saved to your account.';
    const body = keeps
      ? `<div class="ob-callout"><b>Your records are already here.</b><span>${graded ? `We have kept the ${graded} graded course${graded === 1 ? '' : 's'} you already entered, along with everything else.` : 'We have kept everything you already entered.'} Nothing will be changed.</span></div>`
      : `<fieldset class="ob-field"><legend class="sr-only">How would you like to begin?</legend><div class="ob-choices stack">
          <label class="ob-choice"><input type="radio" name="records" value="list"${ob.records === 'list' ? ' checked' : ''}><span class="ob-choice-body"><b>Start with my degree's course list</b><span>Adds the ${esc(info.short)} courses to your CGPA table with grades left blank. Fill them in as you go.</span></span></label>
          <label class="ob-choice"><input type="radio" name="records" value="manual"${ob.records === 'manual' ? ' checked' : ''}><span class="ob-choice-body"><b>I'll add courses myself</b><span>Start with an empty table and add courses one at a time on the CGPA page.</span></span></label>
        </div></fieldset>`;
    return `${stepper(2)}
      <h2 class="ob-title sm" id="obHeading" tabindex="-1">Start your course history.</h2>
      <p class="ob-sub">Choose how you’d like to begin. You never need to upload a document, and you can skip this step.</p>
      <form class="ob-form" data-form="s2" novalidate>${body}
        <p class="ob-hint">${where}</p>
        <div class="ob-actions between">
          <button type="button" class="ob-btn ghost" data-ob="back">Back</button>
          <span class="ob-right"><button type="button" class="ob-link" data-ob="skip">Skip for now</button><button type="submit" class="ob-btn primary">Continue</button></span>
        </div>
      </form>`;
  }

  function stage3View() {
    const d = ob.draft;
    return `${stepper(3)}
      <h2 class="ob-title sm" id="obHeading" tabindex="-1">Set your direction.</h2>
      <p class="ob-sub">Everything on this page is optional. Add what you like now, and leave the rest for later.</p>
      <form class="ob-form" data-form="s3" novalidate>
        <div class="ob-field ob-narrow">
          <label for="obYear">Expected graduation year <span class="ob-opt">optional</span></label>
          ${yearSelect('ob', Number(d.gradYear) || null, nowYear()).replace('<select ', '<select aria-describedby="obYearErr" ')}${fieldErr('obYear')}
        </div>
        <div class="ob-field">
          <label for="obInterests">Academic interests <span class="ob-opt">optional</span></label>
          <input id="obInterests" name="interests" type="text" maxlength="${Core.LIMITS.interests}" enterkeyhint="next" aria-describedby="obInterestsHint" value="${esc(d.interests)}">
          <p class="ob-hint" id="obInterestsHint">For example: machine learning, web development, robotics.</p>
        </div>
        <div class="ob-field">
          <label for="obGoals">Personal academic goals <span class="ob-opt">optional</span></label>
          <textarea id="obGoals" name="goals" rows="3" maxlength="${Core.LIMITS.goals}" aria-describedby="obGoalsHint">${esc(d.goals)}</textarea>
          <p class="ob-hint" id="obGoalsHint">For example: finish the year with a CGPA above 3.5.</p>
        </div>
        <div class="ob-actions between">
          <button type="button" class="ob-btn ghost" data-ob="back">Back</button>
          <span class="ob-right"><button type="button" class="ob-link" data-ob="skip">Skip for now</button><button type="submit" class="ob-btn primary">Enter My Academic Space</button></span>
        </div>
      </form>`;
  }

  const VIEWS = { welcome: welcomeView, stage1: stage1View, stage2: stage2View, stage3: stage3View };

  function go(stage) {
    if (!ob) return;
    ob.stage = stage;
    const body = $('onboardOverlay').querySelector('.ob-body');
    body.innerHTML = VIEWS[stage]();
    const page = $('onboardOverlay').querySelector('.ob-page');
    if (page) page.scrollTop = 0;
    const h = $('obHeading');
    if (h) h.focus({ preventScroll: true });
  }

  function finish(kind) {
    const goManual = ob && ob.records === 'manual' && kind === 'done' && !Core.hasRealRecords(state);
    closeOverlay();
    $('appRoot').style.display = 'block';
    render(); renderPlanner();
    if (window.dlRender) window.dlRender();
    refresh();
    window.scrollTo(0, 0);
    if (!goManual && window.GradacusFocus) window.GradacusFocus.toHeading();   // the removed overlay held focus; without this it fell to the page body
    const name = displayName();
    showToast(kind === 'explore'
      ? 'Welcome. You can set up your profile any time from the account menu.'
      : name ? `Welcome, ${name}. Your academic space is ready.` : 'Your academic space is ready.');
    if (goManual) {
      gotoPage('page-cgpa');
      setTimeout(() => { const b = $('addCourseBtn'); if (b) b.focus(); }, 60);
    }
  }

  function onOverlayClick(e) {
    const b = e.target.closest('[data-ob]');
    if (!b || !ob) return;
    const act = b.dataset.ob;
    if (act === 'start') go('stage1');
    else if (act === 'explore') {
      writeProfile(p => { p.onboarding.status = S.SKIPPED; });
      saveState();
      finish('explore');
    }
    else if (act === 'back') { rememberDraft(); go(ob.stage === 'stage1' ? 'welcome' : ob.stage === 'stage2' ? 'stage1' : 'stage2'); }
    else if (act === 'skip') { if (ob.stage === 'stage2') go('stage3'); else finish('done'); }
  }

  function onOverlaySubmit(e) {
    const form = e.target.closest('form[data-form]');
    if (!form || !ob) return;
    e.preventDefault();
    const kind = form.dataset.form;
    if (kind === 's1') {
      const r = Core.validateEssentials(readFields(form));
      showErrors(form, 'ob', r.errors);
      if (!r.ok) return;
      applyEssentials(r.values, { fresh: true });
      writeProfile(p => { p.preferredName = r.values.name; p.onboarding.status = S.DONE; });
      Object.assign(ob.draft, { name: r.values.name, program: r.values.program, semester: r.values.semester });
      saveState();
      go('stage2');
    } else if (kind === 's2') {
      const picked = form.querySelector('input[name="records"]:checked');
      if (picked) { ob.records = picked.value; applyRecords(ob.records); saveState(); }
      go('stage3');
    } else if (kind === 's3') {
      const f = readFields(form);
      const r = Core.validateOptional(f, nowYear());
      showErrors(form, 'ob', r.errors);
      if (!r.ok) return;
      writeProfile(p => { p.gradYear = r.values.gradYear; p.interests = r.values.interests; p.goals = r.values.goals; });
      saveState();
      finish('done');
    }
  }

  /* ======================================================================
     Profile editor (account menu -> My profile)
     ====================================================================== */
  function openProfile() {
    if (typeof rmOpenModal !== 'function' || !state) return;
    const p = profile() || Core.newProfile(S.DONE);
    const lo = p.gradYear && p.gradYear < nowYear() ? p.gradYear : nowYear();
    const sem = Number.isInteger(state.planner.currentSemester) ? state.planner.currentSemester : '';
    const progOpts = Core.PROGRAMS.map(x => `<option value="${x.value}"${state.program === x.value ? ' selected' : ''}>${x.short} — ${esc(x.name)} (${x.credits} credits)</option>`).join('');
    const where = isGuest || !currentUser ? 'Stored on this device only.' : 'Saved to your account.';
    const body = `<form class="pf-form" novalidate>
        <p class="pf-note">Only you can see this. ${where}</p>
        <div class="field"><label for="pfName">Preferred name</label>
          <input id="pfName" name="name" type="text" maxlength="${Core.LIMITS.name}" autocomplete="given-name" required aria-describedby="pfNameErr" value="${esc(p.preferredName)}">${fieldErr('pfName')}</div>
        <div class="field"><label for="pfProg">Degree program</label>
          <select id="pfProg" name="program" aria-describedby="pfProgHint pfProgErr">${progOpts}</select>
          <p class="ob-hint" id="pfProgHint">Changing this swaps untouched default courses. Courses with grades are always kept.</p>${fieldErr('pfProg')}</div>
        <div class="field"><label for="pfSem">Current semester</label>
          <input id="pfSem" name="semester" type="number" inputmode="numeric" min="1" max="${Core.LIMITS.semesterMax}" step="1" required aria-describedby="pfSemErr" value="${esc(sem)}">${fieldErr('pfSem')}</div>
        <div class="field"><label for="pfYear">Expected graduation year <span class="ob-opt">optional</span></label>
          ${yearSelect('pf', p.gradYear, lo).replace('<select ', '<select aria-describedby="pfYearErr" ')}${fieldErr('pfYear')}</div>
        <div class="field"><label for="pfInterests">Academic interests <span class="ob-opt">optional</span></label>
          <input id="pfInterests" name="interests" type="text" maxlength="${Core.LIMITS.interests}" value="${esc(p.interests)}"></div>
        <div class="field"><label for="pfGoals">Personal academic goals <span class="ob-opt">optional</span></label>
          <textarea id="pfGoals" name="goals" rows="3" maxlength="${Core.LIMITS.goals}">${esc(p.goals)}</textarea></div>
      </form>`;
    const footer = `<button type="button" class="btn ghost" data-pf="cancel">Cancel</button><button type="button" class="btn" data-pf="save">Save changes</button>`;
    const api = rmOpenModal({ title: 'Your academic profile', body, footer, focus: '#pfName' });
    const form = api.q('.pf-form');
    const save = () => {
      const f = readFields(form);
      const e = Core.validateEssentials(f);
      const o = Core.validateOptional(f, lo);
      showErrors(form, 'pf', Object.assign({}, e.errors, o.errors));
      if (!e.ok || !o.ok) return;
      const sync = applyEssentials(e.values, { fresh: false });
      writeProfile(pr => { pr.preferredName = e.values.name; pr.gradYear = o.values.gradYear; pr.interests = o.values.interests; pr.goals = o.values.goals; pr.onboarding.status = S.DONE; });
      nudgeOpen = false;
      saveState();
      render(); renderPlanner(); if (window.dlRender) window.dlRender();
      refresh();
      api.close();
      const bits = sync ? [sync.added && `${sync.added} course${sync.added === 1 ? '' : 's'} added`, sync.removed && `${sync.removed} removed`].filter(Boolean) : [];
      showToast(bits.length ? `Profile saved. Degree switched: ${bits.join(', ')}.` : 'Profile saved.');
    };
    api.q('[data-pf="save"]').addEventListener('click', save);
    api.q('[data-pf="cancel"]').addEventListener('click', api.close);
    form.addEventListener('submit', e => { e.preventDefault(); save(); });
    form.addEventListener('input', clearErrorOnEdit);
    form.addEventListener('change', clearErrorOnEdit);
  }

  /* ======================================================================
     Personalisation of the dashboard and account controls
     ====================================================================== */
  let avatarOriginal = null;
  function refresh() {
    if (!state) return;
    const p = profile();
    const name = p && p.preferredName;
    // The dashboard greeting (heading, supporting line, message) is owned by dashboard.js.

    const ctx = $('dbContext');
    if (ctx) {
      const parts = p ? Core.contextParts({ program: state.program, showProgram: true, semester: state.planner && state.planner.currentSemester, gradYear: p.gradYear }) : [];
      ctx.textContent = parts.join(' · ');
      ctx.hidden = !(p && name && parts.length);
    }
    const dir = $('dbDirection');
    if (dir) {
      const interests = p ? Core.interestList(p.interests) : [];
      const goal = p ? p.goals : '';
      dir.innerHTML = (goal ? `<p class="db-goal"><span>Goal</span> ${esc(goal)}</p>` : '') + (interests.length ? `<p class="db-interests"><span>Interested in</span> ${interests.map(esc).join(', ')}</p>` : '');
      dir.hidden = !(goal || interests.length);
    }
    const you = $('dbYou');                       // the card is shown only when it has something to say
    if (you) you.hidden = !(ctx && !ctx.hidden) && !(dir && !dir.hidden);
    const nudge = $('dbNudge');
    if (nudge) {
      const show = nudgeOpen && !p;
      nudge.hidden = !show;
      if (show && !nudge.firstElementChild) {
        nudge.innerHTML = `<div class="db-nudge-text"><b>Your academic space is taking shape.</b><span>Complete your profile whenever you’re ready to make your dashboard more personal. It takes a minute, and you can skip any part.</span></div>
          <div class="db-nudge-actions"><button type="button" class="btn small" data-nudge="open">Set up my profile</button><button type="button" class="btn small ghost" data-nudge="dismiss">Not now</button></div>`;
      }
    }
    const av = $('userMenuBtn');
    if (av) {
      if (avatarOriginal === null) avatarOriginal = av.innerHTML;
      const ini = name ? Core.initial(name) : '';
      av.innerHTML = ini ? `<span class="tb-initial" aria-hidden="true">${esc(ini)}</span>` : avatarOriginal;
      av.classList.toggle('has-initial', !!ini);
    }
  }

  function onNudgeClick(e) {
    const b = e.target.closest('[data-nudge]');
    if (!b) return;
    if (b.dataset.nudge === 'open') openProfile();
    else {
      writeProfile(p => { p.onboarding.status = S.DISMISSED; });
      nudgeOpen = false;
      saveState();
      refresh();
    }
  }

  /* ======================================================================
     Hooks called from app.js
     ====================================================================== */
  window.gradacusProfile = {
    // Before the first save of a session: decide what this user should see and, for a brand-new account, remember
    // that the welcome has not been completed yet (so closing the tab mid-way does not lose it).
    prepare(ctx) {
      pendingAction = 'none';
      if (!ctx || ctx.loaded === false || !state) return pendingAction;
      pendingAction = Core.entryAction({ profile: state.profile, isNew: !!ctx.isNew });
      if (window.gradacusDashboard) window.gradacusDashboard.startSession({ isNew: !!ctx.isNew });   // visit history for the greeting
      if (pendingAction === 'welcome' && !profile()) state.profile = Core.newProfile(S.PENDING);
      return pendingAction;
    },
    // After the app has rendered: show the welcome, or the quiet invitation, or nothing.
    enter(ctx) {
      if (ob) return;
      nudgeOpen = pendingAction === 'nudge';
      if (pendingAction === 'welcome') openOverlay(ctx && ctx.mode === 'guest' ? 'guest' : 'user');
      refresh();
    },
    hide() {
      closeOverlay();
      if (typeof rmModalStack !== 'undefined') while (rmModalStack.length) rmModalStack[rmModalStack.length - 1].close();
      nudgeOpen = false;
      pendingAction = 'none';
    },
    refresh,
    openProfile,
    menuName: displayName,
    welcomeBack() { const n = displayName(); return n ? `Welcome back, ${n}.` : 'Welcome back.'; }
  };

  // An error message disappears as soon as the field is edited, rather than waiting for the next Continue.
  function clearErrorOnEdit(e) {
    const t = e.target;
    if (!t || !t.closest) return;
    const root = t.closest('.ob-form, .pf-form');
    if (!root) return;
    const group = t.closest('fieldset[aria-describedby], .ob-field, .field');
    if (!group) return;
    group.querySelectorAll('.ob-err:not([hidden])').forEach(err => { err.hidden = true; err.textContent = ''; });
    group.querySelectorAll('[aria-invalid]').forEach(x => x.removeAttribute('aria-invalid'));
    if (group.hasAttribute && group.hasAttribute('aria-invalid')) group.removeAttribute('aria-invalid');
  }

  const overlay = $('onboardOverlay');
  if (overlay) {
    overlay.addEventListener('click', onOverlayClick);
    overlay.addEventListener('submit', onOverlaySubmit);
    overlay.addEventListener('input', clearErrorOnEdit);
    overlay.addEventListener('change', clearErrorOnEdit);
  }
  const nudgeEl = $('dbNudge');
  if (nudgeEl) nudgeEl.addEventListener('click', onNudgeClick);
})();
