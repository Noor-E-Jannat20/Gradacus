// Shared wording (brand-voice.js loads before this file). Declared first because the start-up checks below use it.
const Voice = window.GradacusVoice;
const APP_SCHEMA_VERSION = 2;
const CURRICULUM_DATA_VERSION = 'embedded-v1';

const firebaseConfig = {
  apiKey: "AIzaSyAG5Jez19bPq395Mf3dukdBP1jHZz71Nqs",
  authDomain: "gradacus-fd082.firebaseapp.com",
  projectId: "gradacus-fd082",
  storageBucket: "gradacus-fd082.firebasestorage.app",
  messagingSenderId: "160033318436",
  appId: "1:160033318436:web:2bdcd1bd7e33b5e0245ab1"
};
let auth = null, db = null;
try {
  if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
  }
  auth = firebase.auth();
  // Only remember the signed-in session for as long as this browser tab/window
  // stays open. Closing it (or reopening the app later) requires logging in
  // again, rather than staying signed in indefinitely.
  auth.setPersistence(firebase.auth.Auth.Persistence.SESSION).catch(err => {
    console.error('Could not set session persistence:', err && err.code);
  });
  db = firebase.firestore();
} catch (err) {
  console.error('Firebase failed to initialise:', err);
  document.getElementById('authError').textContent =
    Voice.AUTH.serviceUnavailable;
}
if (location.protocol === 'file:') {
  document.getElementById('authError').textContent =
    Voice.AUTH.localFile;
}
let currentUser = null;
// One-time migration for users who were remembered under the old "stay logged
// in forever" persistence, from before session-only persistence existed. Once
// a user has been through this (or has explicitly logged in since), we never
// force a sign-out again.
let sessionMigrationDone = !!localStorage.getItem('authSessionMigrationDone');
let justSignedIn = false; // true only while an explicit login/signup click is in flight

// Smooth scrolling unless the student (or their device) asked for reduced motion.
const smoothBehavior = () => (window.gradacusPrefs ? window.gradacusPrefs.scrollBehavior() : 'smooth');

// Tab Switching Logic
document.querySelectorAll('.nav-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.nav-tab').forEach(t => { t.classList.remove('active'); t.removeAttribute('aria-current'); });
    document.querySelectorAll('.page-section').forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    tab.setAttribute('aria-current', 'page');
    document.getElementById(tab.dataset.page).classList.add('active');
  });
});

// Jump to a page from any [data-goto] button/link (dashboard shortcuts, planner pointer).
function gotoPage(page){
  const tab = document.querySelector('.nav-tab[data-page="' + page + '"]');
  if (tab) tab.click();
  window.scrollTo({ top: 0, behavior: smoothBehavior() });
}
document.addEventListener('click', e => {
  const g = e.target.closest('[data-goto]');
  if (!g) return;
  e.preventDefault();
  gotoPage(g.dataset.goto);
  if (g.dataset.quick === 'add') setTimeout(() => { const b = document.getElementById('dlAddBtn'); if (b) b.click(); }, 60);
});

// Landing wordmark is plain serif text now (the StrokeText animation was retired with the parchment theme).

// The animated Grainient background was retired with the parchment theme (see styles.css).

// Main navigation: React Bits <RubberSegment /> (vanilla port in rubber-segment.js).
// The original .nav-tab buttons stay in the DOM (hidden) and keep driving page switching,
// so every existing code path (gotoPage, dashboard shortcuts, tab listeners) still works.
(function(){
  const nav = document.querySelector('.nav-tabs');
  const host = document.getElementById('navSegment');
  if (!nav || !host || typeof window.RubberSegment !== 'function') return;   // falls back to the plain buttons
  const tabs = Array.from(nav.querySelectorAll('.nav-tab'));
  const items = tabs.map(t => ({ value: t.dataset.page, labelHtml: t.innerHTML }));
  const activePage = () => (tabs.find(t => t.classList.contains('active')) || tabs[0]).dataset.page;
  let seg = null, small = null;

  // colours come from the design tokens in styles.css (no hard-coded palette here)
  const token = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  function build(){
    const isSmall = window.innerWidth <= 600;
    if (seg && small === isSmall) return;
    const value = seg ? seg.getValue() : activePage();
    if (seg) seg.destroy();
    small = isSmall;
    seg = window.RubberSegment(host, {
      items, defaultValue: value, ariaLabel: 'Sections',
      size: isSmall ? 'sm' : 'md', equalSlots: false, radius: 999, inset: 4,
      trackColor: token('--sb-2'), thumbColor: token('--parch-2'), textColor: token('--on-sb'), activeTextColor: token('--ink'),
      stretch: 100, squash: 3, speed: 1, glide: 75, draggable: true,
      onChange: page => { const t = tabs.find(x => x.dataset.page === page); if (t) t.click(); }
    });
    nav.classList.add('has-segment');
  }
  tabs.forEach(t => t.addEventListener('click', () => { if (seg) seg.setValue(t.dataset.page, true); }));
  window.addEventListener('resize', build);
  build();
})();

/* design-token reader: colours live in styles.css (:root), never hard-coded here */
const cssToken = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

const GRADE_SCALE = [
  {min:97, letter:'A+', point:4.0},
  {min:90, letter:'A',  point:4.0},
  {min:85, letter:'A-', point:3.7},
  {min:80, letter:'B+', point:3.3},
  {min:75, letter:'B',  point:3.0},
  {min:70, letter:'B-', point:2.7},
  {min:65, letter:'C+', point:2.3},
  {min:60, letter:'C',  point:2.0},
  {min:57, letter:'C-', point:1.7},
  {min:55, letter:'D+', point:1.3},
  {min:52, letter:'D',  point:1.0},
  {min:50, letter:'D-', point:0.7},
  {min:-Infinity, letter:'F', point:0.0},
];

const GRADE_TOKEN = {'A+':'--ok','A':'--ok','A-':'--sb','B+':'--sb','B':'--sb','B-':'--med','C+':'--med','C':'--med','C-':'--med','D+':'--hi','D':'--hi','D-':'--hi','F':'--hi'};
const GRADE_COLOR = new Proxy({}, { get: (_, k) => GRADE_TOKEN[k] ? cssToken(GRADE_TOKEN[k]) : cssToken('--muted') });

function gradeFromLetter(letter){
  if (!letter) return null;
  return GRADE_SCALE.find(g => g.letter === letter) || null;
}

function defaultPlanner(){
  return {
    program: 'CSE',
    activeSemesterId: null,
    semesters: []
  };
}

let state = {
  schemaVersion: APP_SCHEMA_VERSION,
  curriculumVersion: CURRICULUM_DATA_VERSION,
  program: '136',
  priorCgpa: '',
  priorCredits: '',
  courses: [],
  planner: defaultPlanner(),
  customCourses: {}
};

function newCourse(code, credits, repeatOf){
  return {
    id: crypto.randomUUID(),
    code: code||'',
    credits: credits!=null?credits:3,
    grade: '',
    included: true,
    replaced: false,
    repeatOf: repeatOf || null
  };
}

const PROGRAM_LINKS = {
  '136': { href: 'https://www.bracu.ac.bd/avilable-program/bachelor-science-computer-science-engineering-cse', text: 'BRACU CSE program page ↗' },
  '124': { href: 'https://www.bracu.ac.bd/avilable-program/bachelor-science-computer-science-cs', text: 'BRACU CS program page ↗' }
};

function render(){
  document.getElementById('program').value = state.program;
  const pl = PROGRAM_LINKS[state.program] || PROGRAM_LINKS['136'];
  const linkEl = document.getElementById('programLink');
  linkEl.href = pl.href;
  linkEl.textContent = pl.text;
  document.getElementById('priorCgpa').value = state.priorCgpa;
  document.getElementById('priorCredits').value = state.priorCredits;

  const body = document.getElementById('courseBody');
  body.innerHTML = '';

  if (state.courses.length === 0){
    body.innerHTML = `<tr class="empty-row"><td colspan="6"><b>${Voice.EMPTY.courses.title}</b><br>${Voice.EMPTY.courses.text}</td></tr>`;
  }

  state.courses.forEach(c => {
    const tr = document.createElement('tr');
    if (!c.included || c.replaced) tr.classList.add('excluded');
    const grade = gradeFromLetter(c.grade);
    const pointHtml = grade
      ? `<span class="grade-pill" style="color:${GRADE_COLOR[grade.letter]}; border:1px solid ${GRADE_COLOR[grade.letter]}66; background:${GRADE_COLOR[grade.letter]}14;">${grade.point.toFixed(1)}</span>`
      : `<span class="grade-pill" style="color:var(--muted); border:1px solid var(--rule);">—</span>`;

    const gradeOptions = ['<option value="">--</option>']
      .concat(GRADE_SCALE.map(g => `<option value="${g.letter}" ${c.grade===g.letter?'selected':''}>${g.letter} (${g.point.toFixed(1)})</option>`))
      .join('');

    const isRetake = !!c.repeatOf;
    const retakeTag = isRetake ? `<span class="retake-tag">retake</span>` : '';

    let actions = '';
    if (c.replaced){
      actions = `<button class="icon-btn text-btn revert" data-action="revert" data-id="${c.id}" title="Undo repeat and restore the original attempt">Undo Repeat</button>`;
    } else {
      actions = `
        <button class="icon-btn text-btn" data-action="repeat" data-id="${c.id}" title="Repeat this course" aria-label="Repeat ${rmEsc(c.code || 'this course')}">Repeat</button>
        <button class="icon-btn danger" data-action="delete" data-id="${c.id}" title="Remove this course" aria-label="Remove ${rmEsc(c.code || 'this course')}">✕</button>
      `;
    }

    tr.innerHTML = `
      <td data-label="Course"><input class="code-input mono code" type="text" data-field="code" data-id="${c.id}" aria-label="Course code" value="${rmEsc(c.code)}" placeholder="CSE101">${retakeTag}</td>
      <td data-label="Credits"><input class="credit-input mono" type="number" step="0.5" min="0" data-field="credits" data-id="${c.id}" aria-label="Credits for ${rmEsc(c.code || 'this course')}" value="${c.credits}"></td>
      <td data-label="Grade"><select class="grade-select mono" data-field="grade" data-id="${c.id}" aria-label="Grade for ${rmEsc(c.code || 'this course')}">${gradeOptions}</select></td>
      <td data-label="Points">${pointHtml}</td>
      <td data-label="Counts">
        <input type="checkbox" data-field="included" data-id="${c.id}" aria-label="Count ${rmEsc(c.code || 'this course')} in CGPA" ${c.included?'checked':''} ${c.replaced?'disabled':''} title="Temporarily exclude this course's GPA from the calculation">
      </td>
      <td>
        <div class="row-actions">${actions}</div>
      </td>
    `;
    body.appendChild(tr);
  });

  attachRowListeners();
  computeAndDisplay();
  if (typeof renderPlannerSummary === 'function' && document.getElementById('plannerCompleted')){
    renderPlannerSummary();
  }
  saveState();
}

function attachRowListeners(){
  document.querySelectorAll('[data-field]').forEach(el => {
    el.addEventListener('input', onFieldChange);
    el.addEventListener('change', onFieldChange);
  });
  document.querySelectorAll('[data-action]').forEach(el => {
    el.addEventListener('click', onRowAction);
  });
}

function onFieldChange(e){
  const id = e.target.dataset.id;
  const field = e.target.dataset.field;
  const course = state.courses.find(c => c.id === id);
  if (!course) return;
  if (field === 'credits'){
    // Only a usable credit value is ever stored: an invalid one is shown as such, left out of the calculation and not saved.
    if (!Integrity.parseCredits(e.target.value).ok){
      if (e.type === 'change'){ e.target.value = course.credits; e.target.removeAttribute('aria-invalid'); fieldNote = Voice.SAVE.creditsRestored; }
      else { e.target.setAttribute('aria-invalid', 'true'); fieldNote = Voice.SAVE.creditsInvalid; }
      updateDataCheck();
      return;
    }
    e.target.removeAttribute('aria-invalid'); fieldNote = '';
  }
  if (field === 'included'){
    course.included = e.target.checked;
  } else {
    course[field] = e.target.value;
  }
  computeAndDisplay();
  saveState();
  if (field === 'grade') {
    renderGradePillOnly(id);
  }
}

function renderGradePillOnly(id){
  const course = state.courses.find(c => c.id === id);
  if (!course) return;
  const row = document.querySelector(`[data-id="${id}"][data-field="grade"]`).closest('tr');
  const grade = gradeFromLetter(course.grade);
  const pillCell = row.children[3];
  pillCell.innerHTML = grade
    ? `<span class="grade-pill" style="color:${GRADE_COLOR[grade.letter]}; border:1px solid ${GRADE_COLOR[grade.letter]}66; background:${GRADE_COLOR[grade.letter]}14;">${grade.point.toFixed(1)}</span>`
    : `<span class="grade-pill" style="color:var(--muted); border:1px solid var(--rule);">—</span>`;
}

function onRowAction(e){
  const id = e.target.dataset.id;
  const action = e.target.dataset.action;
  const idx = state.courses.findIndex(c => c.id === id);
  if (idx === -1) return;
  const course = state.courses[idx];

  if (action === 'delete'){
    if (course.repeatOf){
      const original = state.courses.find(c => c.id === course.repeatOf);
      if (original){ original.replaced = false; original.included = true; }
    }
    state.courses.splice(idx, 1);
    render();
    showToast('Course removed from your Course History.');
  } else if (action === 'repeat'){
    course.replaced = true;
    course.included = false;
    const retake = newCourse(course.code, course.credits, course.id);
    state.courses.splice(idx + 1, 0, retake);
    render();
    showToast(`Retake added for ${course.code || 'this course'}. The earlier attempt no longer counts toward your CGPA.`);
  } else if (action === 'revert'){
    state.courses = state.courses.filter(c => c.repeatOf !== course.id);
    course.replaced = false;
    course.included = true;
    render();
    showToast(`Repeat undone for ${course.code || 'this course'}. The original attempt counts again.`);
  }
}

// Single source of truth for CGPA + credits, used by BOTH tabs so they can never disagree.
// Only included, graded courses count; a grade of F earns no credits.
// Values that are not valid (a previous CGPA of 9, credits of "abc") are left out and reported in the CGPA tab, never calculated with.
// The CGPA arithmetic, in one place. computeStats (below) and the Academic Insights history both call it, so a semester's
// figures are worked out by exactly the rule the CGPA uses. `init` carries the previous record, added first, as before.
function tallyCourses(rows, init){
  let qualityPoints = init ? init.qualityPoints : 0;
  let attemptedCredits = init ? init.attemptedCredits : 0;
  let earnedCredits = init ? init.earnedCredits : 0;
  let tableActiveCredits = 0;
  rows.forEach(c => {
    const status = Integrity.courseStatus(c);
    if (!status.counts) return;
    const credits = status.credits;
    const grade = gradeFromLetter(c.grade);
    if (!grade) return;
    qualityPoints += grade.point * credits;
    attemptedCredits += credits;
    tableActiveCredits += credits;
    if (grade.point > 0) earnedCredits += credits;
  });
  return { qualityPoints, attemptedCredits, earnedCredits, tableActiveCredits };
}

// What the previous record adds before any course is counted. Shared by the CGPA and the Insights history.
function priorInit(prior){
  return {
    qualityPoints: prior.usable ? prior.cgpa * prior.credits : 0,
    attemptedCredits: prior.usable ? prior.credits : 0,
    earnedCredits: prior.usable ? prior.credits : 0
  };
}

function computeStats(){
  const prior = Integrity.effectivePrior(state);
  const hasPrior = prior.usable;
  const priorCgpa = prior.cgpa, priorCredits = prior.credits;

  const t = tallyCourses(state.courses, priorInit(prior));
  const { qualityPoints, attemptedCredits, earnedCredits, tableActiveCredits } = t;

  const cgpa = attemptedCredits > 0 ? (qualityPoints / attemptedCredits) : null;
  return { cgpa, earnedCredits, tableActiveCredits };
}

function computeAndDisplay(){
  const { cgpa, earnedCredits, tableActiveCredits } = computeStats();

  const cgpaEl = document.getElementById('cgpaValue');
  const mirrorEl = document.getElementById('statCgpaMirror');
  if (cgpa === null){
    cgpaEl.textContent = '--';
    cgpaEl.classList.add('dim');
    mirrorEl.textContent = '--';
  } else {
    cgpaEl.textContent = cgpa.toFixed(2);
    cgpaEl.classList.remove('dim');
    mirrorEl.textContent = cgpa.toFixed(2);
  }

  document.getElementById('statCourseCount').textContent = state.courses.length;
  document.getElementById('statTableCredits').textContent = tableActiveCredits;

  const required = parseFloat(state.program);
  const remaining = Math.max(required - earnedCredits, 0);
  const pct = Math.min(100, Math.round((earnedCredits / required) * 100));
  document.getElementById('creditsEarned').textContent = `${round1(earnedCredits)} / ${required}`;
  document.getElementById('gradFill').style.width = pct + '%';
  document.getElementById('gradPct').textContent = pct + '%';
  document.getElementById('gradRemainText').textContent = `${round1(remaining)} credits remaining`;
  document.getElementById('coursesLeft').textContent = remaining <= 0 ? '0' : Math.ceil(remaining / 3);

  // degree-progress ring (concept board)
  const ring = document.getElementById('cgpaRing');
  if (ring){
    ring.style.setProperty('--p', pct);
    document.getElementById('cgpaRingPct').textContent = pct + '%';
    document.getElementById('cgpaRingCap').textContent = `${round1(earnedCredits)} / ${required} credits`;
  }

  // keep the planner tab in sync on every edit, not only on full re-renders
  renderPlannerSummary();
  updateDataCheck();
  insRender();
  scRenderAll();
}

// Says what is left out of the CGPA and why. A note about the value being typed comes first. Reads the records, changes nothing.
let fieldNote = '';
function updateDataCheck(){
  const el = document.getElementById('dataCheck');
  if (!el || !state) return;
  const issues = Integrity.inspectState(state).filter(i => i.area === 'prior' || i.area === 'course' || i.area === 'program' || i.area === 'records').filter(i => i.severity === 'excluded');
  const lines = [];
  if (fieldNote) lines.push(fieldNote);
  issues.slice(0, 4).forEach(i => lines.push(Integrity.describeIssue(i)));
  if (issues.length > 4) lines.push(`and ${issues.length - 4} more.`);
  el.hidden = lines.length === 0;
  el.innerHTML = lines.length ? `<b>${issues.length || fieldNote ? 'Check these values' : ''}</b><ul>${lines.map(l => `<li>${rmEsc(l)}</li>`).join('')}</ul>` : '';
}


/* ---------------- Academic Insights (Cycle 11) ----------------
   insights-core.js works out the history, comparisons and observations from the student's records; insights-view.js turns them
   into HTML. This glue only hands over the records and the app's own rules (tallyCourses, courseStatus, the grade scale) and
   shows the result. It reads state and never assigns to it. The two compare selections live in memory only: nothing is saved. */
const insUi = { a: null, b: null, touched: false };
let insStale = false;
function insContext(){
  const kctx = { info: id => getCourseInfo(id) };
  const stats = computeStats();
  return {
    courses: state.courses,
    semesters: (state.planner.semesters || []).map(s => ({
      id: s.id, number: s.number,
      courses: (s.codes || []).map(id => {
        const info = getCourseInfo(id);
        const cr = info ? parseFloat(info.credits) : NaN;
        return { key: window.GradacusPlanCore.keyOf(kctx, id), code: courseLabel(id), credits: Number.isFinite(cr) ? cr : null };
      })
    })),
    prior: Integrity.effectivePrior(state),
    priorInit,
    status: Integrity.courseStatus,
    point: letter => { const g = gradeFromLetter(letter); return g ? g.point : null; },
    tally: tallyCourses,
    scaleOrder: GRADE_SCALE.map(g => g.letter),
    overall: { cgpa: stats.cgpa, earnedCredits: stats.earnedCredits }
  };
}
function insModel(){
  const IC = window.GradacusInsights;
  const history = IC.buildHistory(insContext());
  const periods = IC.periodsAvailable(history);
  const ids = new Set(periods.map(p => p.id));
  if (!insUi.touched || !ids.has(insUi.a) || !ids.has(insUi.b)){   // a pair the student chose is kept, even a same-period pair (the page explains it)
    const d = IC.defaultPair(history);
    insUi.a = d ? d.a : null; insUi.b = d ? d.b : null;
  }
  return { history, observations: IC.buildObservations(history), periods, ui: insUi, compare: insUi.a && insUi.b ? IC.compare(history, insUi.a, insUi.b) : null };
}
function insRender(force){
  const host = document.getElementById('insightsBody');
  const wrap = document.getElementById('insightsPanel');
  if (!host || !wrap || !window.GradacusInsights || !window.GradacusInsightsView || !state || !state.planner) return;
  if (!wrap.open && !force){ insStale = true; return; }      // not shown: rebuilt when it is opened
  insStale = false;
  const focusId = document.activeElement && host.contains(document.activeElement) ? document.activeElement.id : null;
  host.innerHTML = window.GradacusInsightsView.render(insModel());
  insScrollCharts();
  const teaser = document.getElementById('insTeaser');
  if (teaser){
    const h = window.GradacusInsights.buildHistory(insContext());
    teaser.textContent = !h.hasAnyRecord ? 'No grades recorded yet'
      : h.history.length ? plural1(h.history.length, 'recorded semester') + ' \u00b7 CGPA ' + (h.totals.cgpa === null ? '--' : h.totals.cgpa.toFixed(2))
      : 'Grades recorded, no semester yet';
  }
  if (focusId){ const el = document.getElementById(focusId); if (el) el.focus(); }
}
// Narrow screens start the wide chart at the latest semester. Drawn while the page is hidden there is no width yet, so this
// is also run when the CGPA tab is opened.
function insScrollCharts(){
  document.querySelectorAll('#insightsBody .ins-chart-scroll').forEach(el => { if (el.offsetParent !== null) el.scrollLeft = el.scrollWidth; });
}
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.nav-tab[data-page="page-cgpa"]')) setTimeout(insScrollCharts, 80); });
window.addEventListener('resize', () => { clearTimeout(insScrollCharts.t); insScrollCharts.t = setTimeout(insScrollCharts, 150); });
function plural1(n, word){ return n + ' ' + word + (n === 1 ? '' : 's'); }
document.getElementById('insightsPanel') && document.getElementById('insightsPanel').addEventListener('toggle', e => { if (e.target.open && insStale) insRender(true); });
document.addEventListener('change', e => {
  const sel = e.target.closest && e.target.closest('select[data-ins]');
  if (!sel) return;
  insUi[sel.dataset.ins] = sel.value; insUi.touched = true;
  insRender(true);
});

/* ---------------- Scenario tools (Cycle 12) ----------------
   scenario-core.js calculates, scenario-view.js draws. Everything here is HYPOTHETICAL and lives only in the two objects
   below: nothing is written to `state`, nothing is saved, and a scenario is thrown away when the records are replaced
   (sign-out, account switch) or the page is reloaded. This glue never assigns to state and never calls saveState().
   It replaces the earlier "Grade Scenario" panel, which swapped one grade into the live record and put it back. */
const SC_DEFAULT_GFORM = { kind: 'grade', courseId: '', grade: '', credits: '3', code: '', error: '' };
const SC_DEFAULT_PFORM = { type: 'leave-out', id: '', semId: '', error: '' };
const scG = { entries: [], form: Object.assign({}, SC_DEFAULT_GFORM) };
const scP = { edits: [], form: Object.assign({}, SC_DEFAULT_PFORM), pre: '' };
let scStateRef = null, scActions = [];
function scSync(){
  if (scStateRef === state) return;
  scStateRef = state;
  scG.entries = []; scG.form = Object.assign({}, SC_DEFAULT_GFORM);
  scP.edits = []; scP.form = Object.assign({}, SC_DEFAULT_PFORM); scP.pre = '';
}
const scEl = id => document.getElementById(id);
const scReady = () => window.GradacusScenario && window.GradacusScenarioView && state && state.planner;
const scVisible = id => { const e = scEl(id); return !!e && e.offsetParent !== null; };
function scRowLabel(c){ return String(c.code || '').trim() || 'Course without a code'; }

/* --- grade scenarios --- */
function scGradeCtx(){
  return { courses: state.courses, prior: Integrity.effectivePrior(state), priorInit, status: Integrity.courseStatus,
    point: letter => { const g = gradeFromLetter(letter); return g ? g.point : null; }, tally: tallyCourses, parseCredits: Integrity.parseCredits };
}
function scGradeOptions(){
  const live = state.courses.filter(c => c.included && !c.replaced);
  const note = c => { const st = Integrity.courseStatus(c); return st.counts ? c.grade : (c.grade ? c.grade + ', not usable' : 'no grade yet'); };
  const mk = rows => rows.map(c => ({ id: c.id, label: scRowLabel(c) + ' (' + note(c) + ')' }));
  return { grades: GRADE_SCALE.filter(g => g.point !== null && g.point !== undefined).map(g => g.letter),
    courses: { grade: mk(live), credits: mk(live), repeat: mk(live.filter(c => Integrity.courseStatus(c).counts)) } };
}
function scEntryText(e){
  const c = state.courses.find(x => String(x.id) === String(e.courseId));
  const name = c ? scRowLabel(c) : 'A course that is no longer in your history';
  if (e.kind === 'grade') return name + ': ' + (c && c.grade ? c.grade : 'no grade yet') + ' \u2192 ' + e.grade;
  if (e.kind === 'credits') return name + ': ' + (c ? c.credits : '?') + ' \u2192 ' + e.credits + ' credits';
  if (e.kind === 'repeat') return 'Repeat ' + name + ': ' + (c && c.grade ? c.grade : '?') + ' \u2192 ' + e.grade;
  return 'Proposed ' + (String(e.code || '').trim() || 'course') + ': ' + e.credits + ' credits, ' + e.grade;
}
function scKeepFocus(host, fn){
  const f = document.activeElement && host.contains(document.activeElement) ? document.activeElement.id : null;
  fn();
  if (f){ const el = document.getElementById(f); if (el) el.focus(); }
}
function scGuidance(){
  const SC = window.GradacusScenario, plan = rmModel(), pctx = rmPlanContext();
  const norm = s => String(s || '').trim().toUpperCase();
  const invalid = Integrity.inspectState(state).filter(i => i.area === 'course' && i.severity === 'excluded' && i.id != null).map(i => ({ id: i.id, code: i.label }));
  const gradedKeys = new Set(state.courses.filter(c => Integrity.courseStatus(c).counts).map(c => norm(c.code)));
  const cur = plan.semesters.find(s => s.status === 'current');
  const ungradedCurrent = cur ? cur.courses.filter(c => c.known && !c.completed && !gradedKeys.has(c.key)).map(c => {
    const row = state.courses.find(r => r.included && !r.replaced && norm(r.code) === c.key);
    return { id: row ? row.id : null, code: c.code, credits: c.credits };
  }) : [];
  return SC.buildGuidance({ plan, planCtx: pctx, invalid, priorProblem: Integrity.effectivePrior(state).problem, ungradedCurrent });
}
function scRenderGrades(){
  if (!scReady() || !scEl('scGradePanel')) return;
  scSync();
  const SV = window.GradacusScenarioView, SC = window.GradacusScenario;
  const opts = scGradeOptions(), f = scG.form;
  const list = opts.courses[f.kind] || [];
  if (f.kind !== 'proposed' && !list.some(c => String(c.id) === String(f.courseId))) f.courseId = list.length ? list[0].id : '';
  const guide = scGuidance(); scActions = guide.all;
  scEl('scGuide').innerHTML = SV.guidanceHtml(guide.cgpa, 'Worth looking at');
  const formHost = scEl('scGForm');
  if (!formHost.contains(document.activeElement)) formHost.innerHTML = SV.gradeFormHtml(f, opts);
  const result = SC.gradeScenario(scGradeCtx(), { entries: scG.entries });
  const bad = new Map(result.problems.map(p => [p.index, p.message]));
  scEl('scGSteps').innerHTML = SV.stepsHtml(scG.entries.map((e, i) => ({ text: scEntryText(e), problem: bad.get(i) || '' })), 'Remove step');
  scEl('scGResult').innerHTML = SV.gradeResultHtml(result, computeStats().cgpa);
  scEl('scGDiscard').hidden = scG.entries.length === 0;
}
function scAddGrade(){
  const f = scG.form, P = Integrity;
  const fail = m => { f.error = m; scEl('scGForm').innerHTML = window.GradacusScenarioView.gradeFormHtml(f, scGradeOptions()); scEl('scAddBtn') && scEl('scAddBtn').focus(); };
  let entry;
  if (f.kind === 'proposed'){
    const cr = P.parseCredits(f.credits);
    if (!cr.ok) return fail(window.GradacusScenario.creditsMessage(cr.reason));
    if (!f.grade) return fail('Choose a grade.');
    entry = { kind: 'proposed', code: f.code, credits: f.credits, grade: f.grade };
  } else {
    if (!f.courseId) return fail('Choose a course.');
    if (f.kind === 'credits'){
      const cr = P.parseCredits(f.credits);
      if (!cr.ok) return fail(window.GradacusScenario.creditsMessage(cr.reason));
      entry = { kind: 'credits', courseId: f.courseId, credits: f.credits };
    } else {
      if (!f.grade) return fail('Choose a grade.');
      entry = { kind: f.kind, courseId: f.courseId, grade: f.grade };
    }
    scG.entries = scG.entries.filter(e => !(e.kind === entry.kind && String(e.courseId) === String(entry.courseId)));   // one step per kind and course: a new one replaces the old
  }
  scG.entries.push(entry);
  f.error = ''; f.grade = ''; if (f.kind === 'proposed') f.code = '';
  scEl('scGForm').innerHTML = '';
  scRenderGrades();
  const first = scEl('scGForm').querySelector('select,input'); if (first) first.focus();
}

/* --- plan scenarios --- */
function scPlanSelectOptions(sc){
  const pctx = rmPlanContext(), PC = window.GradacusPlanCore, SC = window.GradacusScenario;
  const sems = sc ? sc.semesters : pctx.semesters;
  const ctxS = Object.assign({}, pctx, { semesters: sems });
  const planned = [];
  sems.slice().sort((a, b) => a.number - b.number).forEach(s => {
    if (PC.statusOfNumber(ctxS, s.number) === 'past') return;
    s.codes.forEach(id => planned.push({ id, label: courseLabel(id) + ' \u00b7 Semester ' + s.number }));
  });
  const credOf = id => { const i = getCourseInfo(id); const n = i ? parseFloat(i.credits) : 0; return Number.isFinite(n) ? n : 0; };
  const semesters = sems.slice().sort((a, b) => a.number - b.number).filter(s => PC.statusOfNumber(ctxS, s.number) !== 'past')
    .map(s => ({ id: s.id, number: s.number, label: 'Semester ' + s.number, count: s.codes.length, credits: s.codes.reduce((t, id) => t + credOf(id), 0), full: s.codes.length >= RM_MAX }));
  return { planned, semesters, candidates: SC.addCandidates(pctx, sems) };
}
function scRenderPlan(){
  if (!scReady() || !scEl('scPlanPanel')) return;
  scSync();
  const SV = window.GradacusScenarioView, SC = window.GradacusScenario;
  const pctx = rmPlanContext();
  const result = SC.planScenario(pctx, { edits: scP.edits });
  const o = scPlanSelectOptions(result), f = scP.form;
  if (f.type === 'add'){ if (!o.candidates.some(c => c.code === f.id)) f.id = o.candidates.length ? o.candidates[0].code : ''; }
  else if (!o.planned.some(c => c.id === f.id)) f.id = o.planned.length ? o.planned[0].id : '';
  if (!o.semesters.some(s => s.id === f.semId)) f.semId = o.semesters.length ? o.semesters[0].id : '';
  const guide = scGuidance(); scActions = guide.all;
  scEl('spGuide').innerHTML = SV.guidanceHtml(guide.planner, 'Worth looking at');
  const formHost = scEl('spForm');
  if (!formHost.contains(document.activeElement)) formHost.innerHTML = SV.planFormHtml(f, o);
  const bad = new Map(result.problems.map(p => [p.index, p.message]));
  const text = e => {
    const n = courseLabel(e.id);
    const sem = pctx.semesters.find(s => s.id === e.toSemId);
    return e.type === 'leave-out' ? 'Leave ' + n + ' out of its semester' : (e.type === 'move' ? 'Move ' : 'Add ') + n + ' ' + (e.type === 'move' ? 'to ' : 'to ') + (sem ? 'Semester ' + sem.number : 'a semester');
  };
  scEl('spSteps').innerHTML = SV.stepsHtml(scP.edits.map((e, i) => ({ text: text(e), problem: bad.get(i) || '' })), 'Remove step');
  scEl('spResult').innerHTML = SV.planResultHtml(result, { issueText: window.GradacusPlanView.issueText });
  scEl('spDiscard').hidden = scP.edits.length === 0;
  // prerequisites
  const cur = pctx.curriculum, seen = new Set(), list = [];
  [].concat(cur.foundation || [], cur.core || [], cur.elective || []).forEach(c => { const k = String(c).toUpperCase(); if (seen.has(k)) return; seen.add(k); const i = pctx.info(k); if (i) list.push({ code: k, name: i.name }); });
  const preHost = scEl('spPreForm');
  if (!preHost.contains(document.activeElement)) preHost.innerHTML = SV.prereqFormHtml(list, scP.pre);
  scEl('spPreResult').innerHTML = SV.prereqResultHtml(scP.pre ? SC.prerequisiteChain(pctx, scP.pre) : null);
}
function scAddPlan(){
  const f = scP.form, SV = window.GradacusScenarioView;
  const fail = m => { f.error = m; scEl('spForm').innerHTML = SV.planFormHtml(f, scPlanSelectOptions(null)); scEl('spAddBtn') && scEl('spAddBtn').focus(); };
  if (!f.id) return fail(f.type === 'add' ? 'Choose a course to add.' : 'Choose a planned course.');
  if (f.type !== 'leave-out' && !f.semId) return fail('Choose a semester.');
  scP.edits.push(f.type === 'leave-out' ? { type: 'leave-out', id: f.id } : { type: f.type, id: f.id, toSemId: f.semId });
  f.error = '';
  scEl('spForm').innerHTML = '';
  scRenderPlan();
  const first = scEl('spForm').querySelector('select,input'); if (first) first.focus();
}
function scRenderAll(){ if (scVisible('scGradePanel')) scRenderGrades(); if (scVisible('scPlanPanel')) scRenderPlan(); }

/* --- events --- */
function scApplyAction(id){
  const a = scActions.find(x => x.id === id); if (!a) return;
  const p = a.preset || {};
  if (a.tool === 'goto'){
    gotoPage(p.page);
    setTimeout(() => { const t = scEl(p.target); if (t){ t.scrollIntoView({ block: 'center' }); if (/^(INPUT|SELECT|BUTTON)$/.test(t.tagName)) t.focus({ preventScroll: true }); } }, 120);
  } else if (a.tool === 'grades'){
    scG.form = Object.assign({}, SC_DEFAULT_GFORM, scG.form, { error: '', grade: '' }, p.kind === 'proposed' ? { kind: 'proposed', code: p.code || '', credits: String(p.credits || 3) } : { kind: p.kind, courseId: p.courseId });
    scEl('scGForm').innerHTML = ''; scRenderGrades();
    scEl('scGradePanel').scrollIntoView({ block: 'start' });
    const c = scEl('scCourse') || scEl('scCode'); if (c) c.focus({ preventScroll: true });
  } else if (a.tool === 'plan'){
    scP.form = Object.assign({}, SC_DEFAULT_PFORM, { type: p.type || 'leave-out', id: p.id || '', semId: p.semId || '' });
    scEl('spForm').innerHTML = ''; scRenderPlan();
    if (p.semId && p.type === 'leave-out'){ const sem = scEl('spCourse'); const want = [...(sem ? sem.options : [])].find(o => state.planner.semesters.find(s => s.id === p.semId && s.codes.includes(o.value))); if (want){ scP.form.id = want.value; scEl('spForm').innerHTML = ''; scRenderPlan(); } }
    scEl('scPlanPanel').scrollIntoView({ block: 'start' });
    const c = scEl('spCourse'); if (c) c.focus({ preventScroll: true });
  } else if (a.tool === 'prereq'){
    scP.pre = p.code; scEl('spPreForm').innerHTML = ''; scRenderPlan();
    scEl('spPreForm').scrollIntoView({ block: 'center' });
    const c = scEl('scPre'); if (c) c.focus({ preventScroll: true });
  }
}
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('[data-sc-act],[data-sc-add],[data-sc-remove],#scGDiscard,#spDiscard');
  if (!t) return;
  if (t.dataset.scAct) return scApplyAction(t.dataset.scAct);
  if (t.dataset.scAdd === 'grade') return scAddGrade();
  if (t.dataset.scAdd === 'plan') return scAddPlan();
  if (t.dataset.scRemove !== undefined){
    const i = +t.dataset.scRemove;
    if (t.closest('#scGSteps')){ scG.entries.splice(i, 1); scRenderGrades(); }
    else { scP.edits.splice(i, 1); scRenderPlan(); }
    return;
  }
  if (t.id === 'scGDiscard'){ scG.entries = []; scG.form = Object.assign({}, SC_DEFAULT_GFORM); scEl('scGForm').innerHTML = ''; scRenderGrades(); showToast('Scenario discarded. Your records were never changed.'); }
  if (t.id === 'spDiscard'){ scP.edits = []; scP.form = Object.assign({}, SC_DEFAULT_PFORM); scEl('spForm').innerHTML = ''; scRenderPlan(); showToast('Scenario discarded. Your roadmap was never changed.'); }
});
document.addEventListener('change', e => {
  const g = e.target.closest && e.target.closest('[data-sc-field]');
  if (g){
    scG.form[g.dataset.scField] = g.value; scG.form.error = '';
    // A message is removed only when a select changes (that happens at once). For a text or number field 'change' fires on blur, i.e. while the
    // student is pressing Add, and removing a line there would shift the button from under the pointer.
    if (g.tagName === 'SELECT'){ const er = document.querySelector('#scGForm .sc-error'); if (er) er.remove(); }
    if (g.dataset.scField === 'kind'){ scG.form.grade = ''; scG.form.courseId = ''; scEl('scGForm').innerHTML = ''; scRenderGrades(); const k = scEl('scKind'); if (k) k.focus(); }
    return;
  }
  const p = e.target.closest && e.target.closest('[data-sp-field]');
  if (p){
    scP.form[p.dataset.spField] = p.value; scP.form.error = ''; const er = document.querySelector('#spForm .sc-error'); if (er) er.remove();   // plan fields are all selects
    if (p.dataset.spField === 'type'){ scP.form.id = ''; scEl('spForm').innerHTML = ''; scRenderPlan(); const k = scEl('spType'); if (k) k.focus(); }
    return;
  }
  if (e.target.matches && e.target.matches('[data-sc-pre]')){ scP.pre = e.target.value; scRenderPlan(); const s = scEl('scPre'); if (s) s.focus(); }
});
document.addEventListener('input', e => {
  const g = e.target.closest && e.target.closest('[data-sc-field]');
  if (g && (g.dataset.scField === 'credits' || g.dataset.scField === 'code')){ scG.form[g.dataset.scField] = g.value; scG.form.error = ''; const er = document.querySelector('#scGForm .sc-error'); if (er) er.remove(); }   // typing: safe to remove
});
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.nav-tab[data-page="page-cgpa"],.nav-tab[data-page="page-planner"]')) setTimeout(scRenderAll, 90); });
/* ---------------- end of scenario tools ---------------- */

function round1(n){ return Math.round(n*10)/10; }

function showToast(msg){
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(showToast._timer);
  // longer messages stay a little longer so they can be read (2.4 s minimum, 7 s maximum)
  showToast._timer = setTimeout(() => t.classList.remove('show'), Math.min(7000, Math.max(2400, String(msg).length * 55)));
}

function buildScaleTable(){
  const body = document.getElementById('scaleBody');
  const rows = [
    ['97 – 100','A+','4.0'],['90 – <97','A','4.0'],['85 – <90','A-','3.7'],
    ['80 – <85','B+','3.3'],['75 – <80','B','3.0'],['70 – <75','B-','2.7'],
    ['65 – <70','C+','2.3'],['60 – <65','C','2.0'],['57 – <60','C-','1.7'],
    ['55 – <57','D+','1.3'],['52 – <55','D','1.0'],['50 – <52','D-','0.7'],
    ['< 50','F','0.0'],
  ];
  body.innerHTML = rows.map(r => `<tr><td class="mono">${r[0]}</td><td style="color:${GRADE_COLOR[r[1]]}">${r[1]}</td><td class="mono">${r[2]}</td></tr>`).join('');
}

// ---- BRAC University course data ----
// `lab: true` marks courses that are commonly run with an accompanying lab/practical
// component; `project: true` marks courses centered on a capstone or term project.
// This is a general guide compiled from public course records, not an official
// curriculum document — always confirm the current requirement against BRACU's
// own course pages before registering.
const COURSE_DB = {
  // Foundation / General Education
  ENG101:{name:'English Fundamentals', credits:3},
  ENG102:{name:'English Composition', credits:3},
  MAT110:{name:'Mathematics I', credits:3},
  MAT120:{name:'Mathematics II', credits:3, lab:true},
  MAT215:{name:'Mathematics III', credits:3},
  MAT216:{name:'Mathematics IV', credits:3},
  PHY111:{name:'Principles of Physics I', credits:3, lab:true},
  PHY112:{name:'Principles of Physics II', credits:3, lab:true},
  STA201:{name:'Elements of Statistics and Probability', credits:3},
  DEV101:{name:'Bangladesh Studies', credits:3},
  HUM103:{name:'Ethics and Culture', credits:3},
  // CSE department courses
  CSE101:{name:'Introduction to Computer Science', credits:3},
  CSE110:{name:'Programming Language I', credits:3, lab:true},
  CSE111:{name:'Programming Language II', credits:3, lab:true},
  CSE220:{name:'Data Structures', credits:3, lab:true},
  CSE221:{name:'Algorithms', credits:3, lab:true},
  CSE230:{name:'Discrete Mathematics', credits:3},
  CSE250:{name:'Circuits and Electronics', credits:3, lab:true},
  CSE251:{name:'Electronic Devices and Circuits', credits:3, lab:true},
  CSE260:{name:'Digital Logic Design', credits:3, lab:true, project:true},
  CSE310:{name:'Object-Oriented Programming', credits:3, lab:true},
  CSE320:{name:'Data Communications', credits:3},
  CSE321:{name:'Operating Systems', credits:3, lab:true},
  CSE330:{name:'Numerical Methods', credits:3, lab:true},
  CSE331:{name:'Automata and Computability', credits:3},
  CSE340:{name:'Computer Architecture', credits:3},
  CSE341:{name:'Microprocessors', credits:3, lab:true},
  CSE342:{name:'Computer Systems Engineering', credits:3},
  CSE350:{name:'Digital Electronics and Pulse Techniques', credits:3, lab:true, project:true},
  CSE360:{name:'Computer Interfacing', credits:3, lab:true},
  CSE370:{name:'Database Systems', credits:3, lab:true, project:true},
  CSE371:{name:'Management Information Systems', credits:3},
  CSE390:{name:'Technical Communication', credits:3},
  CSE391:{name:'Programming for the Internet', credits:3, lab:true},
  CSE392:{name:'Signals and Systems', credits:3},
  CSE400:{name:'Final Year Design Project', credits:4, project:true},
  CSE410:{name:'Advanced Programming in UNIX', credits:3, lab:true},
  CSE419:{name:'Programming Languages & Competitive Programming', credits:3, lab:true},
  CSE420:{name:'Compiler Design', credits:3, lab:true},
  CSE421:{name:'Computer Networks', credits:3, lab:true, project:true},
  CSE422:{name:'Artificial Intelligence', credits:3, lab:true, project:true},
  CSE423:{name:'Computer Graphics', credits:3, lab:true},
  CSE424:{name:'Pattern Recognition', credits:3},
  CSE425:{name:'Neural Networks', credits:3},
  CSE426:{name:'Advanced Algorithms', credits:3},
  CSE427:{name:'Machine Learning', credits:3, lab:true},
  CSE428:{name:'Image Processing', credits:3, lab:true, project:true},
  CSE429:{name:'Basic Multimedia Theory', credits:3},
  CSE430:{name:'Digital Signal Processing', credits:3, lab:true},
  CSE431:{name:'Natural Language Processing', credits:3},
  CSE432:{name:'Speech Recognition and Synthesis', credits:3},
  CSE460:{name:'VLSI Design', credits:3, lab:true},
  CSE461:{name:'Introduction to Robotics', credits:3, lab:true},
  CSE462:{name:'Fault-Tolerant Systems', credits:3},
  CSE470:{name:'Software Engineering', credits:3, project:true},
  CSE471:{name:'Systems Analysis and Design', credits:3, lab:true, project:true},
  CSE472:{name:'Human-Computer Interface', credits:3, project:true},
  CSE473:{name:'Financial Engineering & Technology', credits:3},
  CSE474:{name:'Simulation and Modeling', credits:3, lab:true},
  CSE490:{name:'Special Topics', credits:3, project:true},
  CSE491:{name:'Independent Study', credits:3, project:true},
};

const FOUNDATION_CODES = ['ENG101','ENG102','MAT110','MAT120','MAT215','MAT216','PHY111','PHY112','STA201','HUM103'];

const PROGRAM_POOLS = {
  CSE: {
    core: ['CSE110','CSE111','CSE220','CSE221','CSE230','CSE250','CSE251','CSE260','CSE320','CSE321','CSE330','CSE331','CSE340','CSE341','CSE350','CSE360','CSE370','CSE400','CSE420','CSE421','CSE422','CSE423','CSE460','CSE461','CSE470','CSE471'],
    elective: ['CSE101','CSE310','CSE342','CSE371','CSE390','CSE391','CSE392','CSE410','CSE419','CSE424','CSE425','CSE426','CSE427','CSE428','CSE429','CSE430','CSE431','CSE432','CSE462','CSE472','CSE473','CSE474','CSE490','CSE491'],
  },
  CS: {
    core: ['CSE110','CSE111','CSE220','CSE221','CSE230','CSE260','CSE321','CSE330','CSE331','CSE340','CSE370','CSE400','CSE420','CSE421','CSE422','CSE423','CSE470'],
    elective: ['CSE250','CSE251','CSE310','CSE320','CSE341','CSE342','CSE350','CSE360','CSE390','CSE391','CSE392','CSE410','CSE419','CSE424','CSE425','CSE426','CSE427','CSE428','CSE429','CSE430','CSE431','CSE432','CSE460','CSE461','CSE462','CSE471','CSE472','CSE473','CSE474','CSE490','CSE491'],
  }
};

// Maps the CGPA-table "Degree" select (136 / 124 credit programs) onto the
// same course pools used by the planner, and adds any of that program's
// foundation + core courses that aren't already on the table. Existing rows
// (and any grades already entered) are left untouched — this only fills in
// what's missing, it never overwrites or removes anything.
function defaultCourseCodesForProgram(programValue){
  const poolKey = programValue === '124' ? 'CS' : 'CSE';
  const pool = PROGRAM_POOLS[poolKey];
  if (!pool) return [];
  return [...FOUNDATION_CODES, ...pool.core];
}

function loadDefaultCoursesForProgram(programValue){
  const existing = new Set(state.courses.map(c => c.code));
  let added = 0;
  defaultCourseCodesForProgram(programValue).forEach(code => {
    if (existing.has(code)) return;
    const info = COURSE_DB[code];
    if (!info) return;
    state.courses.push(newCourse(code, info.credits));
    existing.add(code);
    added++;
  });
  return added;
}

function getCourseInfo(code) {
  if (state.customCourses && state.customCourses[code]) {
    return state.customCourses[code];
  }
  if (COURSE_DB[code]) {
    return { code: code, name: COURSE_DB[code].name, credits: COURSE_DB[code].credits, tag: 'course', lab: !!COURSE_DB[code].lab, project: !!COURSE_DB[code].project, prereqs: prereqsOf(code) };
  }
  return null;
}


// Name shown for a planned course in compact spots (cards, toasts, dashboard).
// Custom courses show the title the user typed; if it's still unset, fall back to the code.
const CUSTOM_NAME_PLACEHOLDER = 'Click here to edit name';
function courseLabel(id){
  const info = getCourseInfo(id);
  if (!info) return id;
  if (info.isCustom){
    // same order as built-in courses: code first. Only fall back to the title while the code is still the default.
    const code = String(info.code || '').trim();
    if (code && code.toUpperCase() !== 'CUSTOM') return code;
    const name = String(info.name || '').trim();
    if (name && name !== CUSTOM_NAME_PLACEHOLDER) return name;
    return code || id;
  }
  return info.code || id;
}

function getPoolForProgram(program){
  const pools = PROGRAM_POOLS[program];
  const items = [];
  pools.core.forEach(code => items.push({code, tag:'core'}));
  pools.elective.forEach(code => items.push({code, tag:'elective'}));
  FOUNDATION_CODES.forEach(code => items.push({code, tag:'foundation'}));
  
  if (state.customCourses) {
    Object.keys(state.customCourses).forEach(id => {
      items.push({code: id, tag:'custom'});
    });
  }
  
  return items;
}


function freshState(){
  return { schemaVersion: APP_SCHEMA_VERSION, curriculumVersion: CURRICULUM_DATA_VERSION, program:'136', priorCgpa:'', priorCredits:'', courses:[], planner: defaultPlanner(), customCourses: {} };
}

// Saving is blocked until the user's data has loaded successfully, so a failed
// load can never overwrite their cloud data with an empty/default state.
let stateLoaded = false;
// Which signed-in account the in-memory records belong to. A save is only ever written to this account, so records
// loaded for (or left over from) one account can never be written under another (sign-out in another tab, switching accounts).
let stateOwnerUid = null;
const Persist = window.GradacusPersistence;
const Integrity = window.GradacusIntegrity;

function setSyncStatus(text, cls=''){
  const el = document.getElementById('syncStatus');
  if (!el) return;
  el.textContent = text;
  el.className = 'sync-status' + (cls ? ' ' + cls : '');
}

// ---- guest mode: data lives only in this browser (localStorage) ----
const GUEST_KEY = 'gradacus-guest-state';
let isGuest = false;
let cloudWasNew = false;
// What this tab last wrote to (or read from) device storage. An identical write is skipped, and the raw text is what a
// device copy is recognised by if its move into an account is interrupted.
let lastGuestWrite = null, guestRaw = null, guestFailureAnnounced = false;
function writeGuest(){
  let text;
  try { text = JSON.stringify(state); }
  catch(err){ console.error('Guest save failed:', err && err.name); setSyncStatus(Voice.SAVE.statusFailed, 'error'); return; }
  if (text === lastGuestWrite){ setSyncStatus('Saved locally', 'saved'); return; }
  try {
    localStorage.setItem(GUEST_KEY, text);
    lastGuestWrite = text; guestFailureAnnounced = false;
    setSyncStatus('Saved locally', 'saved');           // shown only after the browser accepted the write
  } catch(err){
    console.error('Guest save failed:', err && err.name);
    setSyncStatus(Voice.SAVE.statusFailed, 'error');
    if (!guestFailureAnnounced){ guestFailureAnnounced = true; showToast(Voice.SAVE.guestFailed); }
  }
}
// Records on this device that cannot be read are never silently discarded: a copy is kept under GUEST_KEY + '.unreadable'
// before anything can overwrite them, and the student is told once.
let guestUnreadableNotice = false;
function readGuest(){
  let raw = null;
  guestRaw = null;
  try {
    raw = localStorage.getItem(GUEST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.courses)){ guestRaw = raw; return parsed; }
  } catch(err){ console.error('Guest load failed:', err && err.name); }   // the error text can quote the stored data, so only its name is logged
  if (raw){ Persist.preserveUnreadable(localStorage, GUEST_KEY, raw); guestUnreadableNotice = true; }
  return null;
}
function clearGuest(){ try { localStorage.removeItem(GUEST_KEY); } catch(_){} }
const guestHasWork = g => Persist.guestHasWork(g);
function announceGuestRecovery(){
  if (!guestUnreadableNotice) return;
  guestUnreadableNotice = false;
  showToast(Voice.SAVE.guestUnreadable);
}

function saveState(){
  if (window.gradacusProgress) window.gradacusProgress.afterChange();   // progress recognition looks at what really changed
  if (isGuest && stateLoaded){ writeGuest(); return; }
  if (!currentUser || !stateLoaded) return;
  saveQueue.markDirty();
}

// ---- cloud saving ----
// All account saves go through one queue (persistence-core.js): one write at a time, in order, and "saved" is shown
// only once the server has confirmed the write. If no confirmation arrives the status says so, the changes stay marked
// as unsaved, and the save is retried (and re-sent the moment the browser reports it is back online).
//
// Every write is a compare-and-set on the account document's revision (`rev`): it succeeds only if nobody else has saved since
// this page loaded or last wrote. If someone has, nothing is written, saving pauses, and the student chooses which version to keep
// (openSyncChoice). Identical records are never re-sent. See PERSISTENCE-ARCHITECTURE.md.
const writerId = (() => { try { return crypto.randomUUID(); } catch (_) { return 'w' + Math.random().toString(36).slice(2) + Date.now().toString(36); } })();   // names this tab in the document it saves
let baseRev = 0;                   // revision of the account document that this page last loaded or wrote (0 = no records yet)
let cloudRev = 0, cloudRaw = null, cloudUpdatedAt = null, cloudAdoptedFp = null;   // what the last load found
let adoptionVersion = null;        // the save that carries records moved in from this device; the device copy is removed only after it is confirmed
let adoptingFp = null;             // fingerprint of the device copy being moved in (stored with that save)
let failureAnnounced = false;      // one message per run of failures, not one per retry
let authRetried = false;           // a refreshed sign-in token is tried once before the student is asked to sign in again
let signingOut = false;            // the student asked to sign out (or delete the account): not an "expired session"
let authNotice = '';               // a message for the sign-in screen after the next sign-out
let pendingChoice = null;          // { remote, localJson, reason } while the student has not yet chosen between two versions
const sigOf = (json, nra) => json + '|' + (nra === null || nra === undefined ? 'null' : nra);

// Changes this device holds that the server has not confirmed. Said plainly: this is a copy on THIS device, not a promise about the server.
function keepDraft(uid, json){
  if (!uid) return false;
  let text = json;
  if (text == null){ try { text = JSON.stringify(state); } catch(_) { return false; } }
  return Persist.writePending(localStorage, uid, { json: text, baseRev, at: new Date().toISOString(), adoptFp: adoptingFp });
}
const dropDraft = uid => Persist.clearPending(localStorage, uid);
function keepDraftOnExit(){
  if (currentUser && !isGuest && stateLoaded && stateOwnerUid === currentUser.uid && saveQueue.hasUnsaved()) keepDraft(stateOwnerUid);
}

const syncBannerEl = document.getElementById('syncBanner');
let syncBannerAction = null;
function showSyncBanner(text, label, action){
  document.getElementById('syncBannerText').textContent = text;
  const btn = document.getElementById('syncBannerBtn');
  btn.textContent = label || ''; btn.style.display = label ? '' : 'none';
  syncBannerAction = action || null;
  syncBannerEl.style.display = 'flex';
}
function hideSyncBanner(){ syncBannerEl.style.display = 'none'; syncBannerAction = null; }
document.getElementById('syncBannerBtn').addEventListener('click', () => { if (syncBannerAction) syncBannerAction(); });

function onSaveStatus(status, info, detail){
  if (!currentUser || isGuest) return;
  const kind = detail && detail.kind;
  if (status === 'saved'){
    failureAnnounced = false; authRetried = false;
    if (!pendingChoice) dropDraft(stateOwnerUid);        // the server holds these changes now, so the device copy is no longer needed
    if (!pendingChoice) hideSyncBanner();
    setSyncStatus('All changes saved', 'saved');
  }
  else if (status === 'saving'){ setSyncStatus('Saving changes\u2026', 'saving'); }
  else if (status === 'conflict'){
    setSyncStatus(Voice.SAVE.statusConflict, 'error');
    keepDraft(stateOwnerUid);
    if (info && info.remote && !pendingChoice){
      openSyncChoice({ remote: info.remote, localJson: null, reason: 'conflict' });
    }
  }
  else if (status === 'auth'){
    setSyncStatus(Voice.SAVE.statusAuth, 'error');
    keepDraft(stateOwnerUid);
    handleAuthProblem();
  }
  else if (status === 'waiting' || status === 'failed'){
    setSyncStatus(status === 'waiting' ? Voice.SAVE.statusWaiting : Voice.SAVE.statusFailed, status === 'waiting' ? 'saving' : 'error');
    if (!failureAnnounced){
      failureAnnounced = true;
      let msg = status === 'waiting' ? Voice.SAVE.cloudWaiting : Voice.SAVE.cloudFailed;
      if (status === 'failed' && kind === 'too-large') msg = Voice.SAVE.cloudTooLarge;
      else if (status === 'failed' && kind === 'rejected') msg = (info && info.code === 'gradacus/invalid') ? Voice.SAVE.notSavable : Voice.SAVE.cloudRejected;
      if (adoptionVersion !== null && kind !== 'too-large' && kind !== 'rejected') msg = Voice.SAVE.adoptFailed;
      showToast(msg);
    }
  }
}
// The sign-in could not be used to save. A refreshed token fixes the common case; if not, say so and ask the student to sign in again.
function handleAuthProblem(){
  const u = auth && auth.currentUser;
  if (u && !authRetried){
    authRetried = true;
    u.getIdToken(true).then(() => { if (currentUser === u) saveQueue.resume(); }, () => askToSignInAgain());
    return;
  }
  askToSignInAgain();
}
function askToSignInAgain(){
  showToast(Voice.SAVE.authExpired);
  showSyncBanner(Voice.SAVE.authBanner, Voice.SAVE.authSignInAgain, () => { if (auth) auth.signOut(); });   // the draft stays on this device (keepDraft above)
}

const saveQueue = Persist.makeSaveQueue({
  getSnapshot: () => {
    if (!currentUser || isGuest || !stateLoaded || stateOwnerUid !== currentUser.uid) return null;   // nothing may be written
    state.schemaVersion = APP_SCHEMA_VERSION;
    state.curriculumVersion = CURRICULUM_DATA_VERSION;
    const nra = Persist.nextReminderAt(state, Date.now());
    const gate = Integrity.checkWritable(state);
    if (!gate.ok) return { uid: currentUser.uid, json: '', invalid: gate.reason, nextReminderAt: null };
    const json = JSON.stringify(state);
    return { uid: currentUser.uid, json, sig: sigOf(json, nra), nextReminderAt: nra, adoptedFp: adoptingFp };
  },
  // Resolves only when Firestore has acknowledged the transaction (this app does not enable offline persistence).
  write: snap => {
    if (snap.invalid){ console.error('Records not in a savable shape:', snap.invalid); return Promise.reject(Object.assign(new Error('Records not savable'), { code: 'gradacus/invalid' })); }
    keepDraft(snap.uid, snap.json);                          // before the network: if this page dies now, the edit is still on this device
    const ref = db.collection('users').doc(snap.uid);
    const ctx = { baseRev, writerId, nowIso: new Date().toISOString(), schemaVersion: APP_SCHEMA_VERSION, deleteField: firebase.firestore.FieldValue.delete() };
    return db.runTransaction(tx => Persist.commitWithRevision(tx, ref, snap, ctx)).then(r => {
      if (stateOwnerUid === snap.uid) baseRev = r.rev;
      return r;
    });
  },
  onStatus: onSaveStatus,
  isOnline: () => navigator.onLine !== false
});
saveQueue.onSaved(version => {
  if (adoptionVersion !== null && version >= adoptionVersion){
    adoptionVersion = null; adoptingFp = null;
    clearGuest(); lastGuestWrite = null;            // the account now holds these records: only now is the device copy removed
    showToast(Voice.SAVE.adoptSaved);
  }
});
const flushSave = () => saveQueue.flush();
window.addEventListener('online', () => { saveQueue.notifyOnline(); checkForRemoteChanges(); });
window.addEventListener('offline', () => { if (saveQueue.hasUnsaved()) setSyncStatus(Voice.SAVE.statusWaiting, 'saving'); });
// Closing the tab with changes the server has not confirmed: keep them on this device, and let the browser ask first.
window.addEventListener('beforeunload', e => {
  if (currentUser && !isGuest && saveQueue.hasUnsaved()){ keepDraftOnExit(); e.preventDefault(); e.returnValue = ''; }
});
window.addEventListener('pagehide', keepDraftOnExit);

// Don't lose the last few edits when the tab is closed or hidden; look for newer records when it comes back.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden'){ keepDraftOnExit(); flushSave(); }
  else checkForRemoteChanges();
});

// Same-account changes made elsewhere while this page had nothing unsaved are picked up quietly. If this page HAS unsaved
// changes, nothing is fetched: the revision check at the moment of saving is what protects both sides.
let lastRemoteCheck = 0, checkingRemote = false;
async function checkForRemoteChanges(){
  if (checkingRemote || !currentUser || isGuest || !stateLoaded || !db || stateOwnerUid !== currentUser.uid) return;
  if (saveQueue.hasUnsaved() || saveQueue.blockedKind() || pendingChoice) return;
  if (document.querySelector('.dl-modal.open, .rm-modal')) return;               // never replace records under an open dialog
  if (Date.now() - lastRemoteCheck < 15000) return;
  lastRemoteCheck = Date.now(); checkingRemote = true;
  const uid = stateOwnerUid, seq = authSeq;
  try {
    const doc = await Persist.withTimeout(db.collection('users').doc(uid).get({ source: 'server' }), 10000);
    if (seq !== authSeq || stateOwnerUid !== uid || saveQueue.hasUnsaved() || pendingChoice) return;
    const d = doc.exists ? doc.data() : null;
    const rev = d && Number.isInteger(d.rev) && d.rev >= 0 ? d.rev : 0;
    if (rev > baseRev){
      const found = Persist.classifyCloudDoc(true, d.data);
      if (found.kind === Persist.CLOUD.OK){
        state = normalizeLoadedState(found.state);
        baseRev = rev;
        saveQueue.reset();
        saveQueue.setBaseline(sigOf(d.data, d.nextReminderAt === undefined ? null : d.nextReminderAt));
        rerenderAll();
        setSyncStatus('All changes saved', 'saved');
        showToast(Voice.SAVE.refreshedFromAccount);
      }
    }
  } catch(_) { /* offline or slow: looked at again the next time the page is shown */ }
  finally { checkingRemote = false; }
}

// Redraw everything from `state` (after the records were replaced by a version the student chose, or by a newer saved one).
function rerenderAll(){
  if (window.gradacusPrefs) window.gradacusPrefs.apply();
  if (window.dlEnsure) dlEnsure();
  render();
  renderPlanner();
  if (window.dlRender) dlRender();
  if (window.tbRefresh) window.tbRefresh();
}

/* ---- two versions of the records: the student decides, nothing is overwritten silently ---- */
function summarizeRecordsJson(json){
  const r = Persist.classifyCloudDoc(true, json);
  if (r.kind !== Persist.CLOUD.OK) return null;
  const st = r.state;
  return {
    courses: st.courses.length,
    graded: st.courses.filter(c => c && c.grade).length,
    semesters: ((st.planner && st.planner.semesters) || []).length,
    deadlines: ((st.deadlines && st.deadlines.items) || []).length
  };
}
function whenText(iso){ try { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString(); } catch(_) { return ''; } }
function downloadFile(name, text){
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
// json: a records string (or null = what is on screen now). source says where the copy came from.
function exportRecords(source, json){
  try {
    let records;
    if (json == null) records = state;
    else { try { records = JSON.parse(json); } catch(_) { records = null; } }
    const payload = { app: 'Gradacus', format: 1, exportedAt: new Date().toISOString(), source, schemaVersion: APP_SCHEMA_VERSION };
    if (records) payload.records = records; else payload.unreadableText = json;   // a copy we cannot read is still handed over untouched
    const day = new Date().toISOString().slice(0, 10);
    downloadFile('gradacus-records-' + source + '-' + day + '.json', JSON.stringify(payload, null, 2));
    showToast(Voice.SAVE.exportDone);
  } catch(err){ console.error('Export failed:', err && err.name); showToast(Voice.SAVE.exportFailed); }
}

let syncChoiceFocus = null;
function closeSyncChoice(){
  const el = document.getElementById('syncDialog');
  if (el) el.remove();
  document.body.style.overflow = '';
  const f = syncChoiceFocus; syncChoiceFocus = null;
  if (f && f.focus && document.contains(f)) f.focus();
}
function openSyncChoice(opts){
  pendingChoice = opts;
  saveQueue.hold();                                         // nothing is written while the choice is open
  closeSyncChoice();
  syncChoiceFocus = document.activeElement;
  const draft = opts.reason === 'draft';
  const localJson = opts.localJson != null ? opts.localJson : (() => { try { return JSON.stringify(state); } catch(_) { return null; } })();
  opts.localJson = localJson;
  const loc = localJson ? summarizeRecordsJson(localJson) : null, rem = opts.remote.json ? summarizeRecordsJson(opts.remote.json) : null;
  const col = (title, sum, when) => `<div class="sd-col"><h3>${title}</h3>${when ? `<p class="sd-when">${rmEsc(when)}</p>` : ''}${sum
    ? `<dl><dt>Courses</dt><dd>${sum.courses}</dd><dt>With a grade</dt><dd>${sum.graded}</dd><dt>Roadmap semesters</dt><dd>${sum.semesters}</dd><dt>Deadlines</dt><dd>${sum.deadlines}</dd></dl>`
    : '<p class="sd-when">Can’t be read by this version.</p>'}</div>`;
  const remoteWhen = opts.remote.updatedAt ? 'Saved ' + whenText(opts.remote.updatedAt) : '';
  const wrap = document.createElement('div');
  wrap.className = 'dl-modal open sync-dialog'; wrap.id = 'syncDialog';
  wrap.innerHTML = `<div class="dl-mbox" role="alertdialog" aria-modal="true" aria-labelledby="sdTitle" aria-describedby="sdIntro" tabindex="-1">
    <h2 id="sdTitle" tabindex="-1">${Voice.SAVE.conflictTitle}</h2>
    <p id="sdIntro">${draft ? Voice.SAVE.conflictRecoveredIntro : Voice.SAVE.conflictIntro}</p>
    <div class="sd-cols">${col(draft ? 'Unsaved changes on this device' : 'This page', loc, '')}${col('Saved in your account', rem, remoteWhen)}</div>
    ${rem ? '' : `<p class="sd-note">${Voice.SAVE.remoteUnreadable}</p>`}
    <div class="sd-dl"><button type="button" class="btn small ghost" data-sd="dl-local">Download ${draft ? 'the device' : 'this page’s'} version</button><button type="button" class="btn small ghost" data-sd="dl-remote">Download the saved version</button></div>
    <p class="sd-note">${Voice.SAVE.conflictDiscardNote}</p>
    <div class="sd-actions"><button type="button" class="btn" data-sd="saved" ${rem ? '' : 'disabled'}>${Voice.SAVE.keepSaved}</button><button type="button" class="btn" data-sd="device">${draft ? 'Keep the device version' : Voice.SAVE.keepDevice}</button>${draft ? '' : `<button type="button" class="btn ghost" data-sd="later">${Voice.SAVE.decideLater}</button>`}</div>
  </div>`;
  document.body.appendChild(wrap);
  document.body.style.overflow = 'hidden';
  const box = wrap.querySelector('.dl-mbox');
  wrap.addEventListener('click', e => {
    const b = e.target.closest('[data-sd]'); if (!b || !pendingChoice) return;
    const a = b.dataset.sd;
    if (a === 'saved') chooseSavedVersion();
    else if (a === 'device') chooseDeviceVersion();
    else if (a === 'later') decideLater();
    else if (a === 'dl-local') exportRecords(draft ? 'this-device-unsaved' : 'this-page-unsaved', pendingChoice.localJson);
    else if (a === 'dl-remote') exportRecords('account-saved', pendingChoice.remote.json);
  });
  wrap.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !draft){ e.preventDefault(); decideLater(); }
    else if (e.key === 'Tab' && window.GradacusFocus) window.GradacusFocus.trap(e, box);
  });
  const h = wrap.querySelector('h2'); (h || box).focus({ preventScroll: true });
  setSyncStatus(Voice.SAVE.statusConflict, 'error');
}
function decideLater(){
  closeSyncChoice();
  showSyncBanner(Voice.SAVE.conflictBanner, Voice.SAVE.conflictReview, () => { if (pendingChoice) openSyncChoice(pendingChoice); });
}
function chooseSavedVersion(){
  const c = pendingChoice; if (!c) return;
  const found = Persist.classifyCloudDoc(true, c.remote.json);
  if (found.kind !== Persist.CLOUD.OK) return;
  const uid = stateOwnerUid;
  pendingChoice = null; closeSyncChoice(); hideSyncBanner();
  saveQueue.reset();                                         // this page's unsaved edits are dropped: the student chose the saved version
  dropDraft(uid);
  state = normalizeLoadedState(found.state);
  baseRev = c.remote.rev;
  adoptionVersion = null; adoptingFp = null; failureAnnounced = false; authRetried = false;
  saveQueue.setBaseline(sigOf(c.remote.json, c.remote.nextReminderAt));
  rerenderAll();
  setSyncStatus('All changes saved', 'saved');
  showToast(Voice.SAVE.keptSavedDone);
}
function chooseDeviceVersion(){
  const c = pendingChoice; if (!c) return;
  if (c.reason === 'draft'){
    const f = Persist.classifyCloudDoc(true, c.localJson);
    if (f.kind !== Persist.CLOUD.OK) return;
    state = normalizeLoadedState(f.state);
  }
  pendingChoice = null; closeSyncChoice(); hideSyncBanner();
  baseRev = c.remote.rev;                                    // from now on this version is saved on top of the one the student has just seen
  failureAnnounced = false;
  showToast(Voice.SAVE.keptDeviceDone);
  if (c.reason === 'draft') rerenderAll();
  saveQueue.resume();
  saveQueue.markDirty();
}

// Brings an older or hand-edited saved state up to the shape this version expects (used for cloud records and for
// records moved in from this device). Only fills in what is missing; never removes anything.
function normalizeLoadedState(parsed){
  parsed.schemaVersion = APP_SCHEMA_VERSION;
  parsed.curriculumVersion = parsed.curriculumVersion || CURRICULUM_DATA_VERSION;
  if (!parsed.planner || !Array.isArray(parsed.planner.semesters)){
    parsed.planner = defaultPlanner();
  }
  if (!parsed.customCourses) {
    parsed.customCourses = {};
  } else {
    // migrate old custom courses that used code as key
    Object.keys(parsed.customCourses).forEach(k => {
       if (!parsed.customCourses[k].isCustom) {
           parsed.customCourses[k].isCustom = true;
           parsed.customCourses[k].code = k;
           parsed.customCourses[k].tag = 'custom';
       }
    });
  }
  // Duplicate ids, missing containers, impossible preference values. Never deletes a record that has content.
  const rep = Integrity.repairShape(parsed);
  if (rep.repairs.length) console.info('Record repairs applied (counts only):', JSON.stringify(Integrity.summarize(rep.repairs)));
  return parsed;
}

// Returns true if the user's data was loaded (or they are a genuinely new account). cloudKind says which.
// Anything saved that this version cannot read is NOT treated as a new account: saving stays blocked so it is never overwritten.
const LOAD_TIMEOUT_MS = 20000;
let cloudKind = null;
async function loadState(){
  if (!currentUser) return false;
  cloudWasNew = false;
  cloudKind = null;
  cloudRev = 0; cloudRaw = null; cloudUpdatedAt = null; cloudAdoptedFp = null; baseRev = 0;
  try{
    if (!db) throw new Error('Firestore is not available');
    const doc = await Persist.withTimeout(db.collection('users').doc(currentUser.uid).get(), LOAD_TIMEOUT_MS);
    const d = doc.exists ? doc.data() : null;
    const found = Persist.classifyCloudDoc(doc.exists, d ? d.data : undefined);
    cloudKind = found.kind;
    if (found.kind === Persist.CLOUD.UNREADABLE){
      console.error('Saved records could not be read; saving is blocked so they are not overwritten.');
      state = freshState();
      return false;
    }
    cloudRev = d && Number.isInteger(d.rev) && d.rev >= 0 ? d.rev : 0;     // documents saved before Cycle 9 have no revision: 0
    cloudRaw = d && typeof d.data === 'string' ? d.data : null;
    cloudUpdatedAt = d && d.updatedAt || null;
    cloudAdoptedFp = d && d.adoptedGuestFp || null;
    baseRev = cloudRev;
    if (found.kind === Persist.CLOUD.OK){
      state = normalizeLoadedState(found.state);
      // What the server holds, so that identical records are not sent again just because the app opened.
      saveQueue.setBaseline(sigOf(cloudRaw, d.nextReminderAt === undefined ? null : d.nextReminderAt));
      return true;
    }
    // No saved records: brand-new account. Start with the default degree's courses.
    cloudWasNew = true;
    state = freshState();
    loadDefaultCoursesForProgram(state.program);
    return true;
  } catch(err){
    console.error('Load failed:', err && err.code ? err.code : (err && err.name));
    cloudKind = null;
    state = freshState();
    return false;
  }
}

// ---- semester roadmap planner ----
// Visual, semester-by-semester roadmap. Data lives in state.planner (persisted with the rest of the
// app state): { program, activeSemesterId, currentSemester, roadmapSeeded,
//               semesters: [{ id, number, label, codes: [courseId, ...] }] }.
// Course definitions (titles, credits, lab/project flags, prerequisites) are NOT stored here: they are
// looked up through getCourseInfo() / prereqsOf(), i.e. the curriculum data the app already uses.
const RM_MAX = 5;                    // max courses per semester block
const RM_DEFAULT_BLOCKS = 4;         // upcoming blocks generated by default
const RM_SEMESTERS_TO_GRADUATE = 12; // used only to estimate the current semester from credits earned
const rmEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rmEl = id => document.getElementById(id);
let rmNotice = null;                 // inline message shown in the detail panel (limits, duplicates…)

function rmRequiredCredits(){ return state.planner.program === 'CSE' ? 136 : 124; }

// Estimate: credits earned (CGPA tab + prior credits) divided by the typical credits per semester.
function rmEstimateCurrent(){
  const earned = computeStats().earnedCredits;
  if (!(earned > 0)) return 0;                                   // nothing completed yet
  const per = rmRequiredCredits() / RM_SEMESTERS_TO_GRADUATE;
  return Math.floor(earned / per) + 1;
}
function rmCurrentSemester(){
  const m = state.planner.currentSemester;
  return Number.isInteger(m) && m >= 0 ? m : rmEstimateCurrent();
}

// Prerequisites come from the curriculum data (generated into curriculum-data.js from
// src/data/curriculum.json); custom courses may carry their own `prereqs` array.
function prereqsOf(codeId){
  const custom = state.customCourses && state.customCourses[codeId];
  if (custom) return Array.isArray(custom.prereqs) ? custom.prereqs : [];
  const cur = window.GRADACUS_CURRICULUM;
  const entry = cur && cur.courses && cur.courses[codeId];
  return entry && Array.isArray(entry.prereqs) ? entry.prereqs : [];
}

function activeSemester(){
  return state.planner.semesters.find(s => s.id === state.planner.activeSemesterId) || null;
}
function allPlacedCodes(){
  const set = new Set();
  state.planner.semesters.forEach(s => s.codes.forEach(c => set.add(c)));
  return set;
}
function rmSemesterOf(code){
  return state.planner.semesters.find(s => s.codes.includes(code)) || null;
}

/* ---------------- planning model (Cycle 10) ----------------
   plan-core.js decides; this builds its input from the student's records and reads nothing else.
   "Completed" uses the same test as the CGPA's earned credits: counted, graded, and above zero points. */
function rmCompletedCourses(){
  const out = [];
  state.courses.forEach(c => {
    const st = Integrity.courseStatus(c);
    if (!st.counts) return;
    const g = gradeFromLetter(c.grade);
    if (g && g.point > 0) out.push({ code: String(c.code || '').trim().toUpperCase(), credits: st.credits });
  });
  return out;
}
function rmGradedCount(){ return state.courses.filter(c => Integrity.courseStatus(c).counts).length; }
function rmPlanContext(){
  const prog = state.planner.program === 'CS' ? 'CS' : 'CSE';
  const cur = window.GRADACUS_CURRICULUM || { foundation: [], pools: {} };
  const pool = (cur.pools && cur.pools[prog]) || { core: [], elective: [] };
  const prior = Integrity.effectivePrior(state);
  return {
    program: prog, required: rmRequiredCredits(), earned: computeStats().earnedCredits,
    priorCredits: prior.usable ? prior.credits : 0,
    completedCourses: rmCompletedCourses(), currentSemester: rmCurrentSemester(),
    curriculum: { foundation: cur.foundation || [], core: pool.core, elective: pool.elective },
    info: id => getCourseInfo(id),
    semesters: state.planner.semesters.map(s => ({ id: s.id, number: s.number, codes: s.codes })),
    customNamePlaceholder: CUSTOM_NAME_PLACEHOLDER,
    options: { maxCoursesPerSemester: RM_MAX, semestersToGraduate: RM_SEMESTERS_TO_GRADUATE }
  };
}
function rmModel(){ return window.GradacusPlanCore.buildModel(rmPlanContext()); }

// Makes the stored planner data valid (older saves have only {id,label,codes}); idempotent.
// Returns true if it just generated the default blocks.
function rmNormalize(){
  const pl = state.planner;
  if (!Array.isArray(pl.semesters)) pl.semesters = [];
  pl.semesters.forEach(s => {
    if (!s.id) s.id = crypto.randomUUID();
    s.codes = Array.isArray(s.codes) ? [...new Set(s.codes)] : [];
  });

  // numbers: keep valid unique ones, recover from old "Semester 3"-style labels, else append
  const used = new Set();
  pl.semesters.forEach(s => {
    let n = Number.isInteger(s.number) && s.number >= 1 ? s.number : parseInt((String(s.label || '').match(/\d+/) || [])[0], 10);
    if (!(n >= 1) || used.has(n)) n = null;
    s.number = n;
    if (n) used.add(n);
  });
  let top = Math.max(0, ...used);
  pl.semesters.forEach(s => { if (!s.number){ s.number = ++top; used.add(s.number); } });

  let seeded = false;
  if (!pl.roadmapSeeded){
    pl.roadmapSeeded = true;
    if (pl.semesters.length === 0){
      const start = rmCurrentSemester() + 1;
      for (let i = 0; i < RM_DEFAULT_BLOCKS; i++){
        pl.semesters.push({ id: crypto.randomUUID(), number: start + i, label: '', codes: [] });
      }
      pl.activeSemesterId = pl.semesters[0].id;
      seeded = true;
    }
  }
  pl.semesters.sort((a, b) => a.number - b.number);
  pl.semesters.forEach(s => { s.label = 'Semester ' + s.number; });   // label is derived from the number
  if (!pl.semesters.some(s => s.id === pl.activeSemesterId)) pl.activeSemesterId = null;
  return seeded;
}

function rmStats(sem){
  const infos = sem.codes.map(c => getCourseInfo(c));
  return {
    count: sem.codes.length,
    lab: infos.filter(i => i && i.lab).length,
    project: infos.filter(i => i && i.project).length,
    credits: infos.reduce((sum, i) => sum + (i ? (parseFloat(i.credits) || 0) : 0), 0)
  };
}

function renderPlanner(){
  const seeded = rmNormalize();
  if (seeded) saveState();
  rmEl('plannerProgram').value = state.planner.program;
  rmRenderToolbar();
  rmRenderTrack();
  rmRenderDetail();
  renderPlannerSummary();
  insRender();
  scRenderAll();
}

function rmRenderToolbar(){
  const cur = rmCurrentSemester();
  const input = rmEl('rmCurrent');
  if (document.activeElement !== input) input.value = cur;
  const manual = Number.isInteger(state.planner.currentSemester);
  rmEl('rmCurrentAuto').hidden = !manual;
  const earned = round1(computeStats().earnedCredits);
  rmEl('rmCurrentNote').textContent = manual
    ? 'Set by you.'
    : (earned > 0 ? `Estimated from ${earned} credits earned. Change it if this doesn\u2019t look right.` : 'No completed credits yet, so this starts at Semester 1.');
}

/* ---------------- roadmap track (collapsed blocks) ---------------- */
function rmRenderTrack(){
  const track = rmEl('rmTrack');
  const sems = state.planner.semesters;
  const sel = state.planner.activeSemesterId;
  const cur = rmCurrentSemester();

  const model = rmModel(), PV = window.GradacusPlanView;
  const byId = new Map(model.semesters.map(x => [x.id, x]));
  let html = PV.startNodeHtml(model, { gradedCount: rmGradedCount() });
  sems.forEach((sem, i) => {
    const sm = byId.get(sem.id);
    const n = sem.codes.length, full = n >= RM_MAX;
    const codes = sem.codes.map(courseLabel);
    const pips = Array.from({ length: RM_MAX }, (_, k) => `<i class="${k < n ? 'on' : ''}"></i>`).join('');
    const chip = sem.number === cur ? '<span class="rm-chip-now">current</span>' : (sem.number < cur ? '<span class="rm-chip-past">earlier</span>' : '');
    html += `
      <div class="rm-link">${i === 0 ? '' : `<button type="button" class="rm-insert" data-insert="${sem.id}" aria-label="Insert a semester before Semester ${sem.number}" title="Insert a semester here">+</button>`}</div>
      <article class="rm-card rm-${sm ? sm.status : 'future'}${sel === sem.id ? ' selected' : ''}${full ? ' full' : ''}" data-id="${sem.id}">
        <button type="button" class="rm-card-main" data-select="${sem.id}" aria-expanded="${sel === sem.id}" aria-controls="rmDetail">
          <span class="rm-card-top"><span class="rm-sem-label">Semester</span>${chip}</span>
          <span class="rm-sem-num">${sem.number}</span>
          <span class="rm-codes">${n ? codes.map(c => `<span class="rm-code">${rmEsc(c)}</span>`).join('<i class="rm-dot">·</i>') : '<span class="rm-empty">No courses yet</span>'}</span>
          <span class="rm-card-foot"><span class="rm-count">${n} / ${RM_MAX} courses · ${round1(sm ? sm.credits : 0)} cr</span><span class="rm-pips" aria-hidden="true">${pips}</span></span>
          ${sm ? `<span class="rm-flags">${PV.cardFlagsHtml(sm, model)}</span>` : ''}
        </button>
        <button type="button" class="rm-card-add" data-add="${sem.id}">${full ? 'Full · 5 / 5' : '+ Add Course'}</button>
      </article>`;
  });
  html += PV.endNodeHtml(model);
  track.innerHTML = html;
}

/* ---------------- detail view (expanded block) ---------------- */
function rmRenderDetail(){
  const box = rmEl('rmDetail');
  const sem = activeSemester();
  if (!sem){
    box.innerHTML = `<div class="rm-detail-empty">Select a semester block above to see its courses, totals and edit options.</div>`;
    return;
  }
  const model = rmModel(), PV = window.GradacusPlanView;
  const sm = model.semesters.find(x => x.id === sem.id);
  const targets = model.semesters.filter(x => x.status !== 'past' && x.id !== sem.id && x.courses.length < RM_MAX).map(x => ({ id: x.id, number: x.number }));
  const noteFor = code => { const cm = sm && sm.courses.find(k => k.id === code); return cm ? PV.rowNoteHtml(cm, sm, targets) : ''; };
  const rows = sem.codes.length ? sem.codes.map(code => {
    const c = getCourseInfo(code);
    if (c && c.isCustom){
      return `<div class="rm-row rm-row-custom">
        <input class="custom-edit rm-in-code" data-id="${rmEsc(code)}" data-field="code" value="${rmEsc(c.code)}" placeholder="Code" aria-label="Course code">
        <input class="custom-edit rm-in-name" data-id="${rmEsc(code)}" data-field="name" value="${rmEsc(c.name === CUSTOM_NAME_PLACEHOLDER ? '' : c.name)}" placeholder="Course name" aria-label="Course title">
        <span class="rm-row-tags"><span class="tag custom">custom</span></span>
        <input class="custom-edit rm-in-cr" type="number" min="0" step="0.5" data-id="${rmEsc(code)}" data-field="credits" value="${rmEsc(c.credits)}" aria-label="Credits">
        <button type="button" class="icon-btn danger" data-remove="${rmEsc(code)}" aria-label="Remove from Semester ${sem.number}" title="Remove from this semester">✕</button>
        ${noteFor(code)}
      </div>`;
    }
    const tags = `${c && c.lab ? '<span class="tag lab" title="Runs with a lab component">lab</span>' : ''}${c && c.project ? '<span class="tag project" title="Project-centered course">project</span>' : ''}`;
    return `<div class="rm-row">
      <span class="rm-row-code">${rmEsc(c ? c.code : code)}</span>
      <span class="rm-row-title">${rmEsc(c ? c.name : 'Unknown course')}</span>
      <span class="rm-row-tags">${tags}</span>
      <span class="rm-row-cr">${c ? c.credits : 0} cr</span>
      <button type="button" class="icon-btn danger" data-remove="${rmEsc(code)}" aria-label="Remove ${rmEsc(c ? c.code : code)} from Semester ${sem.number}" title="Remove from this semester">✕</button>
      ${noteFor(code)}
    </div>`;
  }).join('') : `<div class="rm-detail-empty">No courses are planned for this semester yet. Use “Add Course” to plan it.</div>`;

  box.innerHTML = `
    <div class="rm-detail-head">
      <label class="rm-num-label">Semester
        <input type="number" id="rmNumInput" min="1" step="1" value="${sem.number}" aria-label="Semester number">
      </label>
      <div class="rm-detail-actions">
        <button type="button" class="btn small" id="rmDetailAdd">+ Add Course</button>
        <button type="button" class="btn small ghost danger" id="rmDetailDelete">Delete Semester</button>
      </div>
    </div>
    <div class="rm-alert" id="rmAlert" role="status" aria-live="polite" ${rmNotice ? '' : 'hidden'}>${rmEsc(rmNotice || '')}</div>
    ${sm ? `<div class="rm-notices" id="rmNotices">${PV.semesterNoticeHtml(sm, model)}</div>` : ''}
    <div class="rm-rows">${rows}</div>
    <div id="rmSummary">${rmSummaryHtml(sem)}</div>`;
}

function rmSummaryHtml(sem){
  const s = rmStats(sem);
  return `<h3 class="rm-sum-title">Summary</h3>
    <div class="rm-sum">
      <div class="stat"><div class="label">Courses</div><div class="val">${s.count} / ${RM_MAX}</div></div>
      <div class="stat"><div class="label">Lab courses</div><div class="val">${s.lab}</div></div>
      <div class="stat"><div class="label">Project courses</div><div class="val">${s.project}</div></div>
      <div class="stat"><div class="label">Total credits</div><div class="val">${round1(s.credits)}</div></div>
    </div>`;
}

function rmNotify(msg){
  rmNotice = msg;
  rmRenderDetail();
  showToast(msg);
}

/* ---------------- semester actions ---------------- */
function rmSelect(id, { toggle = false } = {}){
  rmNotice = null;
  state.planner.activeSemesterId = (toggle && state.planner.activeSemesterId === id) ? null : id;
  renderPlanner();
  saveState();
  const card = document.querySelector(`.rm-card[data-id="${id}"]`);
  if (card && card.scrollIntoView) card.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: smoothBehavior() });
}

function rmAddSemester(){
  rmNotice = null;
  const sems = state.planner.semesters;
  const number = sems.length ? Math.max(...sems.map(s => s.number)) + 1 : rmCurrentSemester() + 1;
  const sem = { id: crypto.randomUUID(), number, label: 'Semester ' + number, codes: [] };
  sems.push(sem);
  state.planner.activeSemesterId = sem.id;
  renderPlanner();
  saveState();
  showToast(`Added Semester ${number}.`);
  const card = document.querySelector(`.rm-card[data-id="${sem.id}"]`);
  if (card && card.scrollIntoView) card.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: smoothBehavior() });
}

// Insert a block in front of `beforeId`: use the first free number after the previous block, or shift
// the later blocks up by one when the numbers are consecutive.
function rmInsertBefore(beforeId){
  rmNotice = null;
  const sems = state.planner.semesters;
  const idx = sems.findIndex(s => s.id === beforeId);
  if (idx < 0) return;
  const prev = sems[idx - 1];
  const candidate = (prev ? prev.number : sems[idx].number - 1) + 1;
  let shifted = false;
  if (sems.some(s => s.number === candidate)){
    sems.forEach(s => { if (s.number >= candidate) s.number += 1; });
    shifted = true;
  }
  const sem = { id: crypto.randomUUID(), number: candidate, label: 'Semester ' + candidate, codes: [] };
  sems.push(sem);
  state.planner.activeSemesterId = sem.id;
  renderPlanner();
  saveState();
  showToast(shifted ? `Inserted Semester ${candidate}. Later semesters moved up by one.` : `Inserted Semester ${candidate}.`);
}

function rmChangeNumber(raw){
  const sem = activeSemester();
  if (!sem) return;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1){
    rmNotify('Enter a whole semester number of 1 or more.');
    rmEl('rmNumInput').value = sem.number;
    return;
  }
  if (n === sem.number) return;
  const clash = state.planner.semesters.find(s => s.id !== sem.id && s.number === n);
  if (clash){
    rmNotice = `Semester ${n} already exists in your roadmap. Choose a different number.`;
    renderPlanner();
    showToast(rmNotice);
    return;
  }
  rmNotice = null;
  sem.number = n;                       // only the label/order changes; courses stay with the block
  renderPlanner();
  saveState();
  showToast(`Renumbered to Semester ${n}.`);
}

function rmDeleteSemester(id){
  const sems = state.planner.semesters;
  const idx = sems.findIndex(s => s.id === id);
  if (idx < 0) return;
  const [removed] = sems.splice(idx, 1);             // only the roadmap block goes; course data is untouched
  if (state.planner.activeSemesterId === id){
    const next = sems[idx] || sems[idx - 1] || null;
    state.planner.activeSemesterId = next ? next.id : null;
  }
  rmNotice = null;
  renderPlanner();
  saveState();
  showToast(`Deleted Semester ${removed.number}.`);
}

function rmRequestDelete(id){
  const sem = state.planner.semesters.find(s => s.id === id);
  if (!sem) return;
  if (sem.codes.length === 0){ rmDeleteSemester(id); return; }
  const m = rmOpenModal({
    title: `Delete Semester ${sem.number}?`,
    body: `<p>Semester ${sem.number} has <b>${sem.codes.length}</b> planned course${sem.codes.length === 1 ? '' : 's'}
      (${sem.codes.map(c => rmEsc(courseLabel(c))).join(', ')}).</p>
      <p>Deleting it removes this block and its plan from your roadmap. The courses themselves are not deleted and can be added to another semester.</p>`,
    footer: `<button type="button" class="btn ghost" data-act="cancel">Cancel</button><button type="button" class="btn danger" data-act="delete">Delete Semester</button>`,
    focus: '[data-act="cancel"]'
  });
  m.q('[data-act="cancel"]').addEventListener('click', m.close);
  m.q('[data-act="delete"]').addEventListener('click', () => { m.close(); rmDeleteSemester(id); });
}

function rmRemoveCourse(code){
  const sem = activeSemester();
  if (!sem) return;
  const i = sem.codes.indexOf(code);
  if (i < 0) return;
  sem.codes.splice(i, 1);
  rmNotice = null;
  renderPlanner();
  saveState();
  showToast(`Removed ${courseLabel(code)} from Semester ${sem.number}.`);
}

/* ---------------- adding a course ---------------- */
function rmMaxMessage(sem){
  return `Semester ${sem.number} already has the maximum of ${RM_MAX} courses. Remove one before adding another.`;
}

// The only place a course is actually added — re-checks every rule.
function rmAddCourseToSemester(sem, code){
  if (sem.codes.length >= RM_MAX){ rmNotify(rmMaxMessage(sem)); return false; }
  if (sem.codes.includes(code)){ rmNotify(`${courseLabel(code)} is already in Semester ${sem.number}.`); return false; }
  const elsewhere = rmSemesterOf(code);
  if (elsewhere){ rmNotify(`${courseLabel(code)} is already planned in Semester ${elsewhere.number}.`); return false; }
  sem.codes.push(code);
  rmNotice = null;
  state.planner.activeSemesterId = sem.id;
  renderPlanner();
  saveState();
  showToast(`Added ${courseLabel(code)} to Semester ${sem.number}.`);
  return true;
}

function rmPrereqStatus(prereqCode, sem){
  const key = String(prereqCode).trim().toUpperCase();
  const done = state.courses.some(c => {
    if (c.replaced || String(c.code || '').trim().toUpperCase() !== key) return false;
    const g = gradeFromLetter(c.grade);
    return g && g.point > 0;
  });
  if (done) return { kind: 'done', text: 'Graded in your Course History' };
  const planned = rmSemesterOf(prereqCode);
  if (planned){
    return planned.number < sem.number
      ? { kind: 'planned', text: `Planned in Semester ${planned.number}` }
      : { kind: 'late', text: `Planned in Semester ${planned.number}, not before this one` };
  }
  return { kind: 'none', text: 'No record in Gradacus' };
}

function rmOpenPrereqConfirm(sem, code, prereqs, onAdded){
  const info = getCourseInfo(code) || { code, name: '' };
  const items = prereqs.map(p => {
    const pi = getCourseInfo(p);
    const st = rmPrereqStatus(p, sem);
    return `<li class="rm-prereq"><span class="rm-prereq-code">${rmEsc(p)}</span>
      <span class="rm-prereq-title">${rmEsc(pi ? pi.name : 'Title not available')}</span>
      <span class="rm-chip ${st.kind}">${rmEsc(st.text)}</span></li>`;
  }).join('');
  const many = prereqs.length > 1;
  const m = rmOpenModal({
    title: 'Prerequisites required',
    body: `<div class="rm-sel"><b>${rmEsc(info.code)}</b> <span>${rmEsc(info.name)}</span></div>
      <p class="rm-mlabel">Required prerequisite course${many ? 's' : ''}${many ? ` (${prereqs.length})` : ''}</p>
      <ul class="rm-prereqs">${items}</ul>
      <p class="rm-warn">Gradacus can’t find ${many ? 'every one of these' : 'this prerequisite'} in your Course History or your plan. Only add this course if you have <b>already completed ${many ? 'all of these prerequisites' : 'this prerequisite'}</b>.
      Choosing “Confirm &amp; Add” means you confirm that you have completed ${many ? 'them' : 'it'}.</p>`,
    footer: `<button type="button" class="btn ghost" data-act="cancel">Cancel</button><button type="button" class="btn" data-act="ok">Confirm &amp; Add</button>`,
    focus: '[data-act="cancel"]'
  });
  m.q('[data-act="cancel"]').addEventListener('click', m.close);
  m.q('[data-act="ok"]').addEventListener('click', () => {
    m.close();
    if (rmAddCourseToSemester(sem, code) && onAdded) onAdded();
  });
}

// Why a course cannot go in a semester right now, or '' when it can. Only an OBVIOUS violation blocks: a prerequisite
// planned in the same or a later semester, or a course that needs this one planned in the same or an earlier semester.
// A prerequisite that is simply not recorded does not block (it may have been completed before Gradacus); it asks for confirmation.
function rmBlockedReason(sem, code){
  const P = window.GradacusPlanCore, ctx = rmPlanContext();
  const check = P.checkPlacement(ctx, code, sem.number);
  return check.ok ? '' : check.blockers.map(b => P.blockerMessage(ctx, b)).join(' ');
}

function rmChooseCourse(semId, code, onAdded, onBlocked){
  const sem = state.planner.semesters.find(s => s.id === semId);
  if (!sem) return;
  if (sem.codes.length >= RM_MAX){ rmNotify(rmMaxMessage(sem)); if (onAdded) onAdded(true); return; }
  const blocked = rmBlockedReason(sem, code);
  if (blocked){ rmNotice = blocked; rmRenderDetail(); if (onBlocked) onBlocked(blocked); else showToast(blocked); return; }
  const prereqs = prereqsOf(code);
  // Every listed prerequisite is completed in Course History or planned in an earlier semester: Gradacus has checked it, so
  // there is nothing to confirm. The confirmation stays only for a prerequisite it cannot verify (not recorded anywhere).
  const states = window.GradacusPlanCore.prereqStates(rmPlanContext(), code, sem.number);
  const verified = states.known && states.items.every(p => p.state === 'done' || p.state === 'planned');
  if (prereqs.length === 0 || verified){
    if (rmAddCourseToSemester(sem, code) && onAdded) onAdded();
    return;
  }
  rmOpenPrereqConfirm(sem, code, prereqs, onAdded);
}

function rmOpenPicker(semId){
  let sem = state.planner.semesters.find(s => s.id === semId);
  if (!sem) return;
  if (sem.codes.length >= RM_MAX){
    state.planner.activeSemesterId = sem.id;
    renderPlanner();
    rmNotify(rmMaxMessage(sem));
    return;
  }
  state.planner.activeSemesterId = sem.id;
  rmNotice = null;
  renderPlanner();

  const m = rmOpenModal({
    title: `Add course to Semester ${sem.number}`,
    wide: true,
    body: `<div class="rm-pick-filters">
        <input type="search" id="rmPickSearch" placeholder="Search course or code…" aria-label="Search courses">
        <select id="rmPickCat" aria-label="Category">
          <option value="all">All</option><option value="core">Core</option><option value="elective">Elective</option>
          <option value="foundation">Foundation</option><option value="custom">Custom</option>
        </select>
      </div>
      <div class="rm-alert" id="rmPickBanner" role="status" aria-live="polite" hidden></div>
      <div class="rm-pick-list" id="rmPickList"></div>`,
    footer: `<button type="button" class="btn ghost" data-act="custom">+ Custom course</button>
      <span class="rm-spacer"></span><span class="rm-pick-count" id="rmPickCount"></span>
      <button type="button" class="btn" data-act="done">Done</button>`,
    focus: '#rmPickSearch'
  });

  const banner = m.q('#rmPickBanner');
  const showBanner = msg => { banner.textContent = msg; banner.hidden = !msg; };

  function renderList(){
    sem = state.planner.semesters.find(s => s.id === semId);
    if (!sem){ m.close(); return; }
    const full = sem.codes.length >= RM_MAX;
    m.q('#rmPickCount').textContent = `${sem.codes.length} / ${RM_MAX} in Semester ${sem.number}`;
    if (full) showBanner(rmMaxMessage(sem));
    const search = m.q('#rmPickSearch').value.trim().toLowerCase();
    const cat = m.q('#rmPickCat').value;
    const placed = allPlacedCodes();

    const pool = getPoolForProgram(state.planner.program).filter(i => !placed.has(i.code));
    let items = pool;
    if (cat !== 'all') items = items.filter(i => i.tag === cat);
    if (search) items = items.filter(i => {
      const info = getCourseInfo(i.code);
      return (info ? info.code : i.code).toLowerCase().includes(search) || (info && String(info.name).toLowerCase().includes(search));
    });
    items.sort((a, b) => ((getCourseInfo(a.code) || {}).code || a.code).localeCompare((getCourseInfo(b.code) || {}).code || b.code));

    const list = m.q('#rmPickList');
    if (items.length === 0){
      list.innerHTML = `<div class="rm-detail-empty">${pool.length === 0
        ? 'No courses are available to add. Every course in this list is already planned in your roadmap.'
        : 'No courses match your search.'}</div>`;
      return;
    }
    const doneCodes = window.GradacusPlanCore.completedSet(rmPlanContext());
    list.innerHTML = items.map(i => {
      const info = getCourseInfo(i.code) || { code: i.code, name: 'Unknown', credits: 3 };
      const np = prereqsOf(i.code).length;
      const completed = doneCodes.has(String(info.code).toUpperCase());
      const why = full ? '' : rmBlockedReason(sem, i.code);
      return `<div class="rm-pick-item${full ? ' is-full' : ''}${why ? ' is-blocked' : ''}">
        <div class="rm-pick-info">
          <div class="rm-pick-line">
            <span class="code">${rmEsc(info.code)}</span>
            <span class="tag ${rmEsc(i.tag)}">${rmEsc(i.tag)}</span>
            ${info.lab ? '<span class="tag lab">lab</span>' : ''}${info.project ? '<span class="tag project">project</span>' : ''}
            <span class="credit-badge">${info.credits}cr</span>
            ${np ? `<span class="rm-prq" title="Has prerequisites">${np} prerequisite${np === 1 ? '' : 's'}</span>` : ''}
            ${completed ? '<span class="rm-prq done" title="Already graded in your Course History">completed</span>' : ''}
          </div>
          <div class="name">${rmEsc(info.name === CUSTOM_NAME_PLACEHOLDER ? '' : info.name)}</div>
          ${why ? `<div class="rm-why">Cannot go in Semester ${sem.number}: ${rmEsc(why)}</div>` : ''}
        </div>
        <div class="pool-actions">
          <button type="button" class="btn small" data-pick="${rmEsc(i.code)}"${why ? ' disabled' : ''}>+ Add</button>
          ${i.tag === 'custom' ? `<button type="button" class="icon-btn text-btn danger" data-delete-custom="${rmEsc(i.code)}">Delete</button>` : ''}
        </div>
      </div>`;
    }).join('');
  }

  m.q('#rmPickSearch').addEventListener('input', renderList);
  m.q('#rmPickCat').addEventListener('change', renderList);
  m.q('[data-act="done"]').addEventListener('click', m.close);

  m.q('#rmPickList').addEventListener('click', e => {
    const pick = e.target.closest('[data-pick]');
    const del = e.target.closest('[data-delete-custom]');
    if (pick){
      showBanner('');
      rmChooseCourse(semId, pick.dataset.pick, full => { if (!full) showBanner(''); renderList(); }, msg => showBanner(msg));
      return;
    }
    if (del){
      if (!del.classList.contains('armed')){
        del.classList.add('armed'); del.textContent = 'Confirm?';
        setTimeout(() => { del.classList.remove('armed'); del.textContent = 'Delete'; }, 3000);
        return;
      }
      deleteCustomCourse(del.dataset.deleteCustom);
      renderList();
    }
  });

  m.q('[data-act="custom"]').addEventListener('click', () => {
    sem = state.planner.semesters.find(s => s.id === semId);
    if (!sem) return;
    if (sem.codes.length >= RM_MAX){ showBanner(rmMaxMessage(sem)); return; }
    if (!state.customCourses) state.customCourses = {};
    const id = 'CUST_' + crypto.randomUUID();
    state.customCourses[id] = { code: 'CUSTOM', name: '', credits: 3, tag: 'custom', isCustom: true };
    sem.codes.push(id);
    state.planner.activeSemesterId = sem.id;
    m.close();
    renderPlanner();
    saveState();
    setTimeout(() => { const inp = document.querySelector('#rmDetail .rm-in-code'); if (inp){ inp.focus(); inp.select(); } }, 60);
  });

  renderList();
}

// Delete a custom course entirely (also pulls it out of any semester it was placed in).
function deleteCustomCourse(id){
  const info = state.customCourses && state.customCourses[id];
  if (!info) return;
  delete state.customCourses[id];
  state.planner.semesters.forEach(sem => { sem.codes = sem.codes.filter(c => c !== id); });
  renderPlanner();
  saveState();
  showToast(`Deleted custom course ${info.code || ''}`.trim() + '.');
}

/* ---------------- modal helper (stackable, Esc closes the top one) ---------------- */
const rmModalStack = [];
function rmOpenModal({ title, body, footer, wide, focus }){
  const GF = window.GradacusFocus;
  const anchor = GF ? GF.capture() : null;                 // Cycle 7: survives re-renders and closed menus
  const prevFocus = GF ? null : document.activeElement;
  const uid = 'rmM' + Math.random().toString(36).slice(2, 8);
  const overlay = document.createElement('div');
  overlay.className = 'rm-modal';
  overlay.innerHTML = `<div class="rm-mbox${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="${uid}">
      <div class="rm-mhead"><h3 id="${uid}">${rmEsc(title)}</h3><button type="button" class="icon-btn" data-x aria-label="Close">✕</button></div>
      <div class="rm-mbody">${body}</div>${footer ? `<div class="rm-mfoot">${footer}</div>` : ''}
    </div>`;
  document.body.appendChild(overlay);
  document.body.classList.add('rm-modal-open');
  let closed = false;
  const api = {
    el: overlay,
    q: sel => overlay.querySelector(sel),
    close(){
      if (closed) return;
      closed = true;
      const i = rmModalStack.indexOf(api);
      if (i >= 0) rmModalStack.splice(i, 1);
      overlay.remove();
      if (!rmModalStack.length) document.body.classList.remove('rm-modal-open');
      if (GF) GF.restore(anchor);
      else if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus();
    }
  };
  rmModalStack.push(api);
  overlay.addEventListener('mousedown', e => { if (e.target === overlay) api.close(); });
  overlay.querySelector('[data-x]').addEventListener('click', api.close);
  const first = (focus && overlay.querySelector(focus)) || overlay.querySelector('button, input, select');
  if (first) setTimeout(() => first.focus(), 0);
  return api;
}
document.addEventListener('keydown', e => {
  if (!rmModalStack.length) return;
  const top = rmModalStack[rmModalStack.length - 1];
  if (e.key === 'Escape'){ e.preventDefault(); top.close(); return; }
  if (e.key === 'Tab'){                                   // keep focus inside the dialog (textareas and links count too)
    if (window.GradacusFocus) window.GradacusFocus.trap(e, top.el.querySelector('.rm-mbox') || top.el);
    else {
      const f = Array.from(top.el.querySelectorAll('button:not([disabled]), input, select, [tabindex]:not([tabindex="-1"])'));
      if (!f.length) return;
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a){ e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z){ e.preventDefault(); a.focus(); }
    }
  }
});

/* ---------------- events ---------------- */
rmEl('rmTrack').addEventListener('click', e => {
  const sel = e.target.closest('[data-select]');
  const add = e.target.closest('[data-add]');
  const ins = e.target.closest('[data-insert]');
  const addSem = e.target.closest('[data-add-semester]');
  if (add) return rmOpenPicker(add.dataset.add);
  if (sel) return rmSelect(sel.dataset.select, { toggle: true });
  if (ins) return rmInsertBefore(ins.dataset.insert);
  if (addSem) return rmAddSemester();
});

rmEl('rmDetail').addEventListener('click', e => {
  const sem = activeSemester();
  if (!sem) return;
  if (e.target.closest('#rmDetailAdd')) return rmOpenPicker(sem.id);
  if (e.target.closest('#rmDetailDelete')) return rmRequestDelete(sem.id);
  const rem = e.target.closest('[data-remove]');
  if (rem) rmRemoveCourse(rem.dataset.remove);
});
rmEl('rmDetail').addEventListener('change', e => {
  if (e.target.id === 'rmNumInput') rmChangeNumber(e.target.value);
  const mv = e.target.closest && e.target.closest('select[data-move]');
  if (mv && mv.value) rmMoveCourse(mv.dataset.move, mv.value);
});
rmEl('rmDetail').addEventListener('keydown', e => {
  if (e.target.id === 'rmNumInput' && e.key === 'Enter'){ e.preventDefault(); e.target.blur(); }
});
// inline edits of custom courses (title / code / credits) — update totals without rebuilding the rows
rmEl('rmDetail').addEventListener('input', e => {
  const input = e.target.closest('.custom-edit');
  if (!input) return;
  const { id, field } = input.dataset;
  if (!state.customCourses || !state.customCourses[id]) return;
  state.customCourses[id][field] = field === 'credits' ? (parseFloat(input.value) || 0) : input.value;
  saveState();
  rmRenderTrack();
  const sem = activeSemester();
  if (sem) rmEl('rmSummary').innerHTML = rmSummaryHtml(sem);
  renderPlannerSummary();
});

// Move a planned course to another semester. The plan changes; Course History never does.
function rmMoveCourse(id, toSemId){
  const P = window.GradacusPlanCore, ctx = rmPlanContext();
  const from = state.planner.semesters.find(s => s.codes.includes(id));
  const to = state.planner.semesters.find(s => s.id === toSemId);
  const r = P.placeCourse(ctx, id, toSemId);
  if (!r.ok){
    const msg = r.reason === 'blocked' ? r.blockers.map(b => P.blockerMessage(ctx, b)).join(' ')
      : r.reason === 'full' ? rmMaxMessage(to)
      : r.reason === 'already-planned' ? `${courseLabel(id)} is already planned in Semester ${r.where}.` : 'That move is not possible.';
    rmNotify(msg);
    return;
  }
  r.semesters.forEach(ns => { const s0 = state.planner.semesters.find(s => s.id === ns.id); if (s0) s0.codes = ns.codes.slice(); });
  rmNotice = null;
  state.planner.activeSemesterId = to.id;
  renderPlanner();
  saveState();
  showToast(`Moved ${courseLabel(id)} from Semester ${from ? from.number : '?'} to Semester ${to.number}.`);
}

// Overview: "Add to Sem N" on a suggested course, and links that open a semester
document.getElementById('plOverview').addEventListener('click', e => {
  const add = e.target.closest('[data-pl-add]');
  const jump = e.target.closest('[data-pl-sem]');
  const go = e.target.closest('[data-goto]');
  if (add){ rmChooseCourse(add.dataset.plTo, add.dataset.plAdd, null, msg => showToast(msg)); return; }
  if (jump){ rmSelect(jump.dataset.plSem); const d = rmEl('rmDetail'); if (d && d.scrollIntoView) d.scrollIntoView({ block: 'nearest' }); return; }
  if (go && typeof gotoPage === 'function'){ e.preventDefault(); gotoPage(go.dataset.goto); }
});
document.querySelectorAll('.nav-tab[data-page="page-planner"]').forEach(t => t.addEventListener('click', () => renderPlanner()));

rmEl('rmAddSemester').addEventListener('click', rmAddSemester);
rmEl('rmCurrent').addEventListener('change', e => {
  const n = parseInt(e.target.value, 10);
  if (!Number.isInteger(n) || n < 0){ rmEl('rmCurrent').value = rmCurrentSemester(); return; }
  state.planner.currentSemester = n;
  renderPlanner();
  saveState();
});
rmEl('rmCurrentAuto').addEventListener('click', () => {
  state.planner.currentSemester = null;
  renderPlanner();
  saveState();
});

// The overview at the top of the Degree Roadmap page. Completed, in-progress, planned and not-yet-planned credits
// are four separate figures (see plan-core.js); this replaces the old three-tile summary that added every planned
// course together, including ones already completed.
function renderPlannerSummary(){
  const box = document.getElementById('plOverview');
  if (!box || !window.GradacusPlanCore || !window.GradacusPlanView) return;
  const m = rmModel();
  const expected = state.planner.program === 'CS' ? '124' : '136';
  const meta = window.GRADACUS_CURRICULUM || {};
  box.innerHTML = window.GradacusPlanView.overviewHtml(m, {
    gradedCount: rmGradedCount(), priorCredits: Integrity.effectivePrior(state).usable ? Integrity.effectivePrior(state).credits : 0,
    programMismatch: String(state.program) !== expected
      ? `The CGPA page is set to the ${state.program}-credit degree, but this roadmap uses ${state.planner.program} (${expected} credits). Figures here follow the roadmap's program.` : '',
    dataNote: meta.version ? `Curriculum data: version ${meta.version}, compiled from public BRACU pages. Confirm with advising.` : ''
  });
}

document.getElementById('plannerProgram').addEventListener('change', e => {
  state.planner.program = e.target.value;
  renderPlanner();
  saveState();
});


// Swap default courses when the degree changes. Only rows that are clearly
// untouched defaults of the OLD degree (no grade, still included, not part of a
// repeat) and absent from the NEW degree are removed. Everything else stays.
function syncCoursesToProgram(oldValue, newValue){
  const oldCodes = new Set(defaultCourseCodesForProgram(oldValue));
  const newCodes = new Set(defaultCourseCodesForProgram(newValue));
  const before = state.courses.length;
  state.courses = state.courses.filter(c => {
    const untouched = !c.grade && c.included && !c.replaced && !c.repeatOf;
    return !(untouched && oldCodes.has(c.code) && !newCodes.has(c.code));
  });
  const removed = before - state.courses.length;
  const added = loadDefaultCoursesForProgram(newValue);
  return { added, removed };
}

document.getElementById('program').addEventListener('change', e => {
  const oldProgram = state.program;
  const newProgram = e.target.value;
  if (oldProgram !== newProgram && !confirm('Switch your degree program?\n\nSuggested courses you haven\u2019t touched that aren\u2019t part of the new degree will be removed. Courses with grades, repeats, and courses you added yourself will be kept.')) {
    e.target.value = oldProgram;
    return;
  }
  state.program = newProgram;
  const { added, removed } = syncCoursesToProgram(oldProgram, state.program);
  render();
  saveState();
  const parts = [];
  if (added) parts.push(`${added} added`);
  if (removed) parts.push(`${removed} removed`);
  showToast(parts.length ? `Degree program switched: ${parts.join(', ')}.` : 'Degree program switched.');
});

document.getElementById('loadDefaultCoursesBtn').addEventListener('click', () => {
  const added = loadDefaultCoursesForProgram(state.program);
  render();
  saveState();
  showToast(added ? `Added ${added} suggested course${added===1?'':'s'} to your Course History. Add your grades whenever you\u2019re ready.` : 'All suggested courses for this degree are already in your Course History.');
});
function bindPriorInput(id, field, parse, badMsg){
  const el = document.getElementById(id);
  el.addEventListener('input', () => {
    const r = el.validity && el.validity.badInput ? { ok: false } : parse(el.value);
    if (r.ok){ el.removeAttribute('aria-invalid'); fieldNote = ''; state[field] = el.value; computeAndDisplay(); saveState(); }
    else { el.setAttribute('aria-invalid', 'true'); fieldNote = badMsg; updateDataCheck(); }          // not stored, not calculated with
  });
  el.addEventListener('change', () => {
    if (el.getAttribute('aria-invalid') !== 'true') return;
    el.value = state[field]; el.removeAttribute('aria-invalid'); fieldNote = Voice.SAVE.priorRestored; updateDataCheck();
  });
}
bindPriorInput('priorCgpa', 'priorCgpa', Integrity.parsePriorCgpa, Voice.SAVE.priorCgpaInvalid);
bindPriorInput('priorCredits', 'priorCredits', Integrity.parsePriorCredits, Voice.SAVE.priorCreditsInvalid);

document.getElementById('addCourseBtn').addEventListener('click', () => {
  state.courses.push(newCourse('', 3));
  render();
  const inputs = document.querySelectorAll('.code-input');
  if (inputs.length) inputs[inputs.length-1].focus();
});

document.getElementById('scaleToggle').addEventListener('click', (e) => {
  const table = document.getElementById('scaleTable');
  table.classList.toggle('open');
  e.target.textContent = table.classList.contains('open') ? 'Hide Grading Scale' : 'View Grading Scale';
});

document.addEventListener('input', (e) => {
  if (e.target.dataset && e.target.dataset.field === 'code'){
    const id = e.target.dataset.id;
    const course = state.courses.find(c => c.id === id);
    if (course){
      const code = String(e.target.value || '').trim().toUpperCase();
      const info = COURSE_DB[code] || (state.customCourses || {})[code];
      if (info && Number(info.credits) > 0 && Number(course.credits) !== Number(info.credits)){
        course.credits = info.credits;
        const creditBox = document.querySelector(`#courseBody [data-field="credits"][data-id="${id}"]`);
        if (creditBox) creditBox.value = info.credits;
        computeAndDisplay();
        saveState();
      }
    }
  }
});

let authMode = 'login';

function setAuthMessage(msg, ok){
  const el = document.getElementById('authError');
  el.textContent = msg || '';
  el.classList.toggle('ok', !!ok);
}

function setAuthMode(mode){
  authMode = mode;
  document.getElementById('authSubmit').textContent = mode === 'login' ? 'Log In' : 'Create Account';
  document.getElementById('authHeading').textContent = mode === 'login' ? 'Welcome back.' : 'Create your academic space.';
  document.getElementById('authSub').textContent = mode === 'login'
    ? 'Pick up wherever you left off.'
    : 'Create an account to organise and sync your academic records across devices.';
  document.getElementById('authSwitchText').textContent = mode === 'login'
    ? "Don't have an account?"
    : 'Already have an account?';
  document.getElementById('authSwitchBtn').textContent = mode === 'login' ? 'Create an account' : 'Log in';
  document.getElementById('authPassword').setAttribute('autocomplete', mode === 'login' ? 'current-password' : 'new-password');
  document.getElementById('authForgot').style.display = mode === 'login' ? 'block' : 'none';
  const nudge = document.getElementById('signupNudge');
  if (nudge) nudge.style.display = mode === 'login' ? 'block' : 'none';
  setAuthMessage('');
}

document.getElementById('authSwitchBtn').addEventListener('click', () => {
  setAuthMode(authMode === 'login' ? 'signup' : 'login');
});
const signupNudgeBtn = document.getElementById('signupNudgeBtn');
if (signupNudgeBtn) signupNudgeBtn.addEventListener('click', () => setAuthMode('signup'));

async function submitAuth(){
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  const submitBtn = document.getElementById('authSubmit');
  setAuthMessage('');

  if (!auth){
    setAuthMessage(Voice.AUTH.serviceUnavailable);
    return;
  }
  if (!email){
    setAuthMessage(Voice.AUTH.emailNeeded);
    return;
  }
  if (!password){
    setAuthMessage(Voice.AUTH.passwordNeeded);
    return;
  }
  if (authMode === 'signup' && password.length < 6){
    setAuthMessage(Voice.AUTH.passwordShort);
    return;
  }

  submitBtn.disabled = true;
  submitBtn.setAttribute('aria-busy', 'true');
  // Any auth-state change from here on is the direct result of this click, not
  // a session Firebase silently restored on page load — so it should never
  // trigger the old-session migration sign-out below.
  justSignedIn = true;
  try{
    if (authMode === 'login'){
      await auth.signInWithEmailAndPassword(email, password);
    } else {
      await auth.createUserWithEmailAndPassword(email, password);
    }
  } catch(err){
    justSignedIn = false;
    console.error('Auth error:', err && err.code);
    setAuthMessage(friendlyAuthError(err));
  } finally {
    submitBtn.disabled = false;
    submitBtn.removeAttribute('aria-busy');
  }
}

document.getElementById('authSubmit').addEventListener('click', submitAuth);
['authEmail','authPassword'].forEach(id => {
  document.getElementById(id).addEventListener('keydown', e => {
    if (e.key === 'Enter'){ e.preventDefault(); submitAuth(); }
  });
});

document.getElementById('authForgotBtn').addEventListener('click', async () => {
  const email = document.getElementById('authEmail').value.trim();
  if (!auth){ setAuthMessage(Voice.AUTH.serviceUnavailable); return; }
  if (!email){ setAuthMessage(Voice.AUTH.resetNeedsEmail); return; }
  try{
    await auth.sendPasswordResetEmail(email);
    setAuthMessage(Voice.AUTH.resetSent, true);
  } catch(err){
    console.error('Reset error:', err && err.code);
    setAuthMessage(friendlyAuthError(err));
  }
});

// Deletes the saved records first, then the sign-in. If the records cannot be deleted nothing else happens. If only the
// sign-in removal fails afterwards, the student is signed out so that nothing can write the records back, and told what to do.
async function deleteAccount(password, msgEl, btn){
  const say = t => { if (msgEl) msgEl.textContent = t; };
  const user = auth && auth.currentUser;
  if (!user || isGuest){ return; }
  if (!password){ say(Voice.SAVE.deleteNeedsPassword); return; }
  btn.disabled = true; say('');
  const uid = user.uid;
  try {
    await user.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(user.email, password));
  } catch(err){
    btn.disabled = false;
    const code = err && err.code || '';
    say(code === 'auth/network-request-failed' ? Voice.SAVE.deleteNetwork : Voice.SAVE.deleteWrongPassword);
    return;
  }
  saveQueue.reset();                       // nothing may be written back while the account is being removed
  signingOut = true;
  try {
    await db.collection('users').doc(uid).delete();
  } catch(err){
    signingOut = false; btn.disabled = false;
    stateOwnerUid = uid; saveQueue.markDirty();     // writing resumes: the records are still there
    say(Voice.SAVE.deleteNetwork);
    return;
  }
  dropDraft(uid);
  stateLoaded = false;
  try {
    authNotice = Voice.SAVE.deleteDone;       // set first: the sign-out notification can arrive before user.delete() resolves
    await user.delete();
    if (window.dlCloseModal) window.dlCloseModal();
  } catch(err){
    console.error('Account removal failed:', err && err.code);
    authNotice = Voice.SAVE.deleteRecordsGoneAuthKept;
    if (window.dlCloseModal) window.dlCloseModal();
    try { await auth.signOut(); } catch(_) { /* ignore */ }
  } finally { signingOut = false; }
}

async function signOutUser(){
  if (!auth) return;
  const uid = stateOwnerUid;
  const saved = await flushSave();          // don't drop edits made in the last half-second
  // Signing out discards what this page holds: if the server has not confirmed the latest changes, ask first.
  if (!saved && saveQueue.hasUnsaved() && !window.confirm(Voice.SAVE.leaveUnsaved)) return;
  if (uid) dropDraft(uid);                  // the student chose to leave: nothing is kept on this device either
  signingOut = true;
  try { await auth.signOut(); } finally { signingOut = false; }
}

// "Return to Welcome Page" for a signed-in user: show the landing page without
// ending the session, with a way straight back into the app.
let welcomeMode = false;
function setWelcomeMode(on){
  welcomeMode = on;
  const ov = document.getElementById('authOverlay');
  ov.classList.toggle('welcome-signed', on);
  document.getElementById('welcomeResume').hidden = !on;
  if (on){
    document.getElementById('welcomeEmail').textContent = (currentUser && currentUser.email) || '';
    document.getElementById('authHeading').textContent = window.gradacusProfile ? window.gradacusProfile.welcomeBack() : 'Welcome back.';
    document.getElementById('authSub').textContent = 'Your session is still active. Pick up wherever you left off.';
  } else {
    setAuthMode(authMode);
  }
}
async function showWelcomePage(){
  if (!currentUser) return;
  await flushSave();
  setWelcomeMode(true);
  document.getElementById('appRoot').style.display = 'none';
  document.getElementById('authOverlay').style.display = 'flex';
  window.scrollTo(0, 0);
  const b = document.getElementById('welcomeContinueBtn'); if (b) b.focus({ preventScroll:true });
}
function leaveWelcomePage(){
  setWelcomeMode(false);
  document.getElementById('authOverlay').style.display = 'none';
  document.getElementById('appRoot').style.display = 'block';
  window.scrollTo(0, 0);
}
document.getElementById('welcomeContinueBtn').addEventListener('click', leaveWelcomePage);
document.getElementById('welcomeSignOutBtn').addEventListener('click', () => { setWelcomeMode(false); signOutUser(); });

document.getElementById('retryLoadBtn').addEventListener('click', () => { if (auth && auth.currentUser) enterApp(auth.currentUser); });

function friendlyAuthError(err){
  return Voice.authError(err && err.code);
}

function setUserBar(mode){
  const guest = mode === 'guest';
  document.getElementById('userBarLabel').textContent = guest ? 'Guest mode' : 'Signed in as';
  document.getElementById('userEmail').style.display = guest ? 'none' : '';
  document.getElementById('guestHint').style.display = guest ? '' : 'none';
}

function enterGuest(){
  authSeq++;
  currentUser = null;
  stateOwnerUid = null;
  saveQueue.reset();
  isGuest = true;
  const saved = readGuest();
  const isNewGuest = !saved;
  lastGuestWrite = saved ? guestRaw : null;
  if (saved){
    state = normalizeLoadedState(saved);
  } else {
    state = freshState();
    loadDefaultCoursesForProgram(state.program);
  }
  stateLoaded = true;
  if (window.gradacusPrefs) window.gradacusPrefs.apply();
  if (window.gradacusProfile) window.gradacusProfile.prepare({ mode:'guest', isNew:isNewGuest, loaded:true });
  if (window.dlEnsure) dlEnsure();
  document.getElementById('authOverlay').style.display = 'none';
  document.getElementById('appRoot').style.display = 'block';
  document.getElementById('loadBanner').style.display = 'none';
  setUserBar('guest');
  setSyncStatus('Saved locally', 'saved');
  render();
  renderPlanner();
  if (window.dlRender) dlRender();
  window.scrollTo(0, 0);
  if (window.gradacusProfile) window.gradacusProfile.enter({ mode:'guest' });
  announceGuestRecovery();
}

function leaveGuestForAuth(mode){
  if (isGuest) writeGuest();    // keep their work so it can move into the account
  isGuest = false;
  stateLoaded = false;
  state = freshState();
  if (window.gradacusPrefs) window.gradacusPrefs.apply();    // the sign-in screen uses the defaults
  if (window.gradacusProfile) window.gradacusProfile.hide();
  setWelcomeMode(false);
  document.getElementById('appRoot').style.display = 'none';
  document.getElementById('authOverlay').style.display = 'flex';
  setAuthMode(mode);
  window.scrollTo(0, 0);
}

document.getElementById('guestBtn').addEventListener('click', enterGuest);

// Guest records live in this browser and every tab shares them. When another tab changes them, this tab shows that copy
// instead of later writing over it from an older one.
window.addEventListener('storage', e => {
  if (e.storageArea !== localStorage || e.key !== GUEST_KEY || !isGuest || !stateLoaded) return;
  if (e.newValue === lastGuestWrite) return;
  const saved = readGuest();
  lastGuestWrite = saved ? guestRaw : null;
  if (saved) state = normalizeLoadedState(saved);
  else { state = freshState(); loadDefaultCoursesForProgram(state.program); }   // the copy was moved into an account or removed in another tab
  rerenderAll();
  showToast(Voice.SAVE.guestChangedElsewhere);
});

buildScaleTable();

let authSeq = 0;

// Load the user's data first, and only then reveal the app, so one account's
// data is never briefly shown to (or saved under) another.
async function enterApp(user){
  const seq = ++authSeq;
  currentUser = user;
  stateOwnerUid = null;
  saveQueue.reset();                       // nothing queued for an earlier account may reach this one
  adoptionVersion = null; adoptingFp = null;
  failureAnnounced = false; authRetried = false;
  pendingChoice = null; closeSyncChoice(); hideSyncBanner();
  stateLoaded = false;
  setSyncStatus('Syncing your records\u2026', 'saving');
  const ok = await loadState();
  if (seq !== authSeq || currentUser !== user) return;   // user changed while loading
  stateLoaded = ok;
  stateOwnerUid = ok ? user.uid : null;
  isGuest = false;

  // 1. Changes this device kept from an earlier visit that the server never confirmed (closed tab, ended session, lost connection).
  let draft = null, draftPlan = { action: 'none' }, restoredDraft = false, draftConflict = null;
  if (ok){
    draft = Persist.readPending(localStorage, user.uid);
    draftPlan = Persist.planRecovery(draft, { rev: cloudRev, json: cloudRaw });
    if (draftPlan.action === 'discard') dropDraft(user.uid);          // the account already holds exactly these changes
    else if (draftPlan.action === 'restore'){
      const f = Persist.classifyCloudDoc(true, draft.json);
      if (f.kind === Persist.CLOUD.OK){ state = normalizeLoadedState(f.state); restoredDraft = true; }
    }
    else if (draftPlan.action === 'conflict') draftConflict = { remote: { rev: cloudRev, json: cloudRaw, updatedAt: cloudUpdatedAt, nextReminderAt: null }, localJson: draft.json };
  }

  // 2. Records saved on this device (guest mode): moved into a brand-new account, left alone if the account already has records.
  const guest = ok ? readGuest() : null;
  const guestFp = guestRaw ? Persist.fingerprint(guestRaw) : null;
  let plan = Persist.planGuestTransfer({ cloudKind, hasWork: guestHasWork(guest), alreadyAdopted: !!(guestFp && cloudAdoptedFp && cloudAdoptedFp === guestFp) });
  let adopted = false;
  if (restoredDraft || draftConflict){
    // Unconfirmed changes from an earlier visit come first; the device copy is never merged into them.
    if (restoredDraft && draft.adoptFp && guestFp && draft.adoptFp === guestFp){ adoptingFp = guestFp; adopted = true; plan = 'none'; }   // the interrupted move continues
    else if (plan === 'adopt') plan = 'keep-separate';
  }
  if (plan === 'adopt'){ state = normalizeLoadedState(guest); adopted = true; adoptingFp = guestFp; }
  else if (plan === 'already-synced'){ clearGuest(); lastGuestWrite = null; }

  if (window.dlEnsure) dlEnsure();
  if (window.gradacusPrefs) window.gradacusPrefs.apply();     // this account's preferences, before anything is shown

  setWelcomeMode(false);
  document.getElementById('authOverlay').style.display = 'none';
  document.getElementById('appRoot').style.display = 'block';
  document.getElementById('userEmail').textContent = user.email;
  setUserBar('user');
  if (window.gradacusProfile) window.gradacusProfile.prepare({ mode:'user', isNew: ok && cloudWasNew, loaded: ok });
  if (ok){
    if (draftConflict) saveQueue.hold();   // no write until the student has chosen between the two versions
    saveState();                           // refreshes the server-side reminder index (nextReminderAt) and saved time zone; writes nothing if identical
    if (restoredDraft) showToast(Voice.SAVE.restoredDraft);
    if (adopted){
      adoptionVersion = saveQueue.version();   // the device copy stays until the server confirms this save (see saveQueue.onSaved)
      if (!restoredDraft) showToast(Voice.SAVE.adoptPending);
    }
  }
  setLoadBanner(ok ? null : (cloudKind === Persist.CLOUD.UNREADABLE ? 'unreadable' : 'failed'));
  if (!ok) setSyncStatus(Voice.SAVE.statusFailed, 'error');
  setAuthMessage('');
  document.getElementById('authEmail').value = '';
  document.getElementById('authPassword').value = '';
  render();
  renderPlanner();
  if (window.dlRender) dlRender();
  if (window.gradacusProfile) window.gradacusProfile.enter({ mode:'user' });
  if (draftConflict) openSyncChoice({ remote: draftConflict.remote, localJson: draftConflict.localJson, reason: 'draft' });
  if (plan === 'keep-separate') showToast(Voice.SAVE.keptSeparate);
  if (plan === 'already-synced') showToast(Voice.SAVE.alreadyAdopted);
  announceGuestRecovery();
}

// The banner shown when records could not be loaded. 'failed' = the default text in index.html; 'unreadable' = saved records
// exist but this version cannot read them; null hides it.
const loadBannerEl = document.getElementById('loadBanner');
const loadBannerDefault = loadBannerEl.querySelector('span').innerHTML;
function setLoadBanner(kind){
  const span = loadBannerEl.querySelector('span');
  if (kind === 'unreadable') span.textContent = Voice.SAVE.unreadableBanner; else span.innerHTML = loadBannerDefault;
  loadBannerEl.style.display = kind ? 'flex' : 'none';
}

if (auth){
  auth.onAuthStateChanged(user => {
    if (user){
      if (!sessionMigrationDone && !justSignedIn){
        // This user wasn't just typed in — Firebase restored them from a
        // session saved under the old "remember forever" persistence. Sign
        // them out once so they land on the login screen like everyone else;
        // once they log back in it's stored session-only from then on.
        sessionMigrationDone = true;
        localStorage.setItem('authSessionMigrationDone', '1');
        auth.signOut();
        return; // the resulting sign-out will re-fire this listener with user=null
      }
      sessionMigrationDone = true;
      localStorage.setItem('authSessionMigrationDone', '1');
      justSignedIn = false;
      enterApp(user);
    } else {
      // Signed out. If the student did not ask for that (the session ended or was revoked), keep what was not yet confirmed
      // on this device before the records are cleared from the page, and say so. Only what is really kept is promised.
      const prevUid = stateOwnerUid, intentional = signingOut;
      let notice = authNotice; authNotice = '';
      if (prevUid && !intentional && !isGuest){
        notice = saveQueue.hasUnsaved() ? (keepDraft(prevUid) ? Voice.SAVE.sessionEndedKept : Voice.SAVE.sessionEndedNotKept) : Voice.SAVE.sessionEnded;
      }
      authSeq++;
      currentUser = null;
      if (isGuest) return;   // a guest session is running; don't tear it down
      if (window.gradacusProfile) window.gradacusProfile.hide();
      setWelcomeMode(false);
      stateLoaded = false;
      stateOwnerUid = null;
      saveQueue.reset();
      adoptionVersion = null; adoptingFp = null;
      pendingChoice = null; closeSyncChoice(); hideSyncBanner();
      setSyncStatus('Not synced');
      state = freshState();
      if (window.gradacusPrefs) window.gradacusPrefs.apply();   // one account's preferences never linger on the sign-in screen
      setLoadBanner(null);
      document.getElementById('authOverlay').style.display = 'flex';
      document.getElementById('appRoot').style.display = 'none';
      if (notice) setAuthMessage(notice, notice === Voice.SAVE.deleteDone);
    }
  });
}

(function(){
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BASE = ['Assignment','Quiz','Exam','Project','Presentation','Other'];
const PRIO = { low:{l:'Low',c:'#6b5d52',w:0}, medium:{l:'Med',c:'#7d420f',w:1}, high:{l:'High',c:'#b5483c',w:2} };
// Course colours are saved with the course, so they must be literal values: this is the earth-tone
// palette (mirrors --c1..--c8 in styles.css). Courses saved before Cycle 6 carry the old violet
// palette; those are mapped to the matching earth tone at render time (stored data is not rewritten).
const COLORS = ['#6b4430','#b5483c','#c9772e','#5f7d4e','#8a6b56','#a0714f','#7d8a5a','#9a8c80'];
const LEGACY_COURSE_COLORS = ['#9382ff','#e59cff','#9cb2ff','#ba9cff','#cdccd0','#7d62ff','#c4b5fd','#a8a6b7'];
function cColor(c){
  const v = c && c.color; if (!v) return 'var(--muted)';
  const i = LEGACY_COURSE_COLORS.indexOf(String(v).toLowerCase());
  return i >= 0 ? COLORS[i] : v;
}
const PRESETS = [10080,4320,1440,720,60];
const WD = ['sun','mon','tue','wed','thu','fri','sat'];
const MON = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const DAY = 864e5;
let F = { course:'', type:'', prio:'', status:'', sort:'due', bucket:'active', showDone:false };
let calMonth = new Date(); calMonth.setDate(1);
let calSel = null;

const D = () => state.deadlines;
const uid = () => 'd' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const pad = n => String(n).padStart(2, '0');
const dstr = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const tstr = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const due = it => new Date(it.due);
const sod = d => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
const dayDiff = d => Math.round((sod(d) - sod(new Date())) / DAY);
// Display only: the student's date/time format choice (Settings). Stored values are never changed.
const fmtDate = d => window.gradacusPrefs ? window.gradacusPrefs.date(d) : d.toLocaleDateString('en-US', Object.assign({month:'short', day:'numeric'}, d.getFullYear() !== new Date().getFullYear() ? {year:'numeric'} : {}));
const fmtTime = d => window.gradacusPrefs ? window.gradacusPrefs.time(d) : d.toLocaleTimeString('en-US', {hour:'numeric', minute:'2-digit'});
const fmtDay = (d, weekday, month) => window.gradacusPrefs ? window.gradacusPrefs.date(d, { weekday, month, year: 'never' }) : d.toLocaleDateString('en-US', { weekday, month, day:'numeric' });
const types = () => BASE.concat(D().customTypes);
const find = id => D().items.find(i => i.id === id);
const course = id => D().courses.find(c => c.id === id);
const prog = it => it.subtasks && it.subtasks.length ? Math.round(it.subtasks.filter(s => s.done).length / it.subtasks.length * 100) : (+it.progress || 0);
const plural = (t, n) => n > 1 ? (/quiz$/i.test(t) ? t + 'zes' : t + 's') : t;
const reminderHint = () => isGuest
  ? 'Reminders are sent by email to your account address. Log in to receive them.'
  : (D().prefs.emailRem === false
    ? 'Deadline email reminders are turned off. Turn them on in Settings to be emailed.'
    : `Reminders are emailed to ${currentUser && currentUser.email ? esc(currentUser.email) : 'your account address'}, even when this page is closed.`);
const remLabel = m => m % 1440 === 0 ? `${m/1440} day${m/1440>1?'s':''}` : m % 60 === 0 ? `${m/60} hour${m/60>1?'s':''}` : `${m} min`;

function ensure(){
  const d = state.deadlines = state.deadlines || {};
  d.items = d.items || []; d.courses = d.courses || []; d.customTypes = d.customTypes || [];
  d.prefs = Object.assign({ defRem:[1440,60], urgentH:48, emailRem:true, view:'list', period:14 }, d.prefs || {});
  delete d.prefs.notif;                                   // browser notifications were removed — reminders are emailed now
  // The server turns a deadline's wall-clock time into an instant using this zone.
  try { d.prefs.tz = Intl.DateTimeFormat().resolvedOptions().timeZone || d.prefs.tz; } catch (e) {}
}
function commit(){ saveState(); render(); }

/* ---------- countdown ---------- */
function cd(ms){
  const over = ms < 0, a = Math.abs(ms);
  const s = Math.floor(a/1000) % 60, m = Math.floor(a/6e4) % 60, h = Math.floor(a/36e5) % 24, d = Math.floor(a/DAY);
  let t;
  if (over) t = d >= 1 ? `${d}d ${h}h` : a >= 36e5 ? `${h}h ${m}m` : `${m}m`;
  else if (a > 7*DAY) t = `${d}d`;
  else if (a >= 3*DAY) t = `${d}d ${h}h`;
  else if (a >= DAY) t = `${d}d ${h}h ${m}m`;
  else if (a >= 36e5) t = `${h}h ${m}m`;
  else t = `${m}m ${s}s`;
  return over ? `Overdue by ${t}` : `${t} remaining`;
}
function cdHtml(it){
  if (it.completedAt){
    const c = new Date(it.completedAt), diff = +due(it) - +c;
    return `<span style="color:var(--ok)">✓ Completed ${fmtDate(c)}${diff >= 0 ? ' (on time)' : ' (after the due time)'}</span>`;
  }
  const ms = +due(it) - Date.now();
  return `<span class="cd ${ms < 0 ? 'over' : ms < D().prefs.urgentH*36e5 ? 'soon' : ''}" data-due="${+due(it)}">${cd(ms)}</span>`;
}
function bucket(it){
  if (it.completedAt) return 'done';
  const d = due(it); if (d < Date.now()) return 'over';
  const n = dayDiff(d); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n <= 7 ? 'week' : 'later';
}
const BK = { over:'Overdue', today:'Today', tomorrow:'Tomorrow', week:'This Week', later:'Later', done:'Completed' };

/* ---------- filtering / sorting ---------- */
function items(){
  const stOk = it => !F.status || (F.status === 'done' ? !!it.completedAt : !it.completedAt && (F.status === 'none' ? prog(it) === 0 : prog(it) > 0));
  const cc = it => (course(it.courseId) || {code:'~'}).code;
  const cmp = {
    due:(a,b) => due(a)-due(b), dueDesc:(a,b) => due(b)-due(a),
    prio:(a,b) => PRIO[b.priority].w-PRIO[a.priority].w || due(a)-due(b),
    course:(a,b) => cc(a).localeCompare(cc(b)) || due(a)-due(b),
    type:(a,b) => a.type.localeCompare(b.type) || due(a)-due(b),
    progress:(a,b) => prog(a)-prog(b) || due(a)-due(b)
  }[F.sort];
  return D().items.filter(i => (!F.course || i.courseId === F.course) && (!F.type || i.type === F.type) && (!F.prio || i.priority === F.prio) && stOk(i)).sort(cmp);
}

/* ---------- rendering ---------- */
let sortOpen = false;
function render(){ if (!state.deadlines) return; ensure(); if (D().prefs.view === 'timeline') D().prefs.view = 'list'; renderToolbar(); renderContent(); if (window.tbRefresh) window.tbRefresh(); }

/* ---------- visual insights ---------- */
function renderViz(){
  const el = $('dlViz'); if (!el) return;
  const now = Date.now(), items = D().items, act = items.filter(i => !i.completedAt);
  if (!items.length){ el.innerHTML = ''; return; }
  const DAYS = 7, today = sod(new Date());

  /* 1. next-7-days workload (line chart: deadlines due per day) */
  const over = act.filter(i => +due(i) < now).length;
  const cols = [];
  for (let k = 0; k < DAYS; k++){
    const d = new Date(+today + k*DAY), key = dstr(d);
    const its = act.filter(i => +due(i) >= now && dstr(due(i)) === key);
    cols.push({ d, key, its });
  }
  const mx = Math.max(3, ...cols.map(c => c.its.length));
  const nextN = cols.reduce((s, c) => s + c.its.length, 0);
  const px = k => (k + .5) / DAYS * 100, py = n => 8 + (1 - n / mx) * 84;       /* shared % mapping for svg + html layers */
  const P = cols.map((c, k) => [px(k) * 7, py(c.its.length)]);                    /* svg is 700 x 100 */
  let path = `M${P[0][0]} ${P[0][1]}`;
  for (let k = 1; k < P.length; k++){ const mxp = (P[k-1][0] + P[k][0]) / 2; path += ` C${mxp} ${P[k-1][1]} ${mxp} ${P[k][1]} ${P[k][0]} ${P[k][1]}`; }
  const area = `${path} L${P[P.length-1][0]} 100 L${P[0][0]} 100 Z`;
  const grid = [0, 1, 2, 3].map(g => `<line x1="0" x2="700" y1="${py(mx * g / 3)}" y2="${py(mx * g / 3)}"/>`).join('');
  const tip = c => `${fmtDay(c.d, 'long', 'short')}: ${c.its.length} due` + (c.its.length ? ' - ' + c.its.map(i => i.title).join(', ') : '');
  const lineChart = `<div class="vz-line">
      <svg viewBox="0 0 700 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="vzArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--sb)" stop-opacity=".35"/><stop offset="1" style="stop-color:var(--sb)" stop-opacity="0"/></linearGradient>
          <linearGradient id="vzStroke" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:var(--sb)"/><stop offset="1" style="stop-color:var(--sb-hi)"/></linearGradient></defs>
        <g class="vz-grid">${grid}</g><path d="${area}" fill="url(#vzArea)"/><path d="${path}" class="vz-ln" stroke="url(#vzStroke)"/></svg>
      ${cols.map((c, k) => `<button type="button" class="vz-pt ${k === 0 ? 'vz-today' : ''}" data-vday="${c.key}" title="${esc(tip(c))}" style="left:${px(k)}%;top:${py(c.its.length)}%"><span>${c.its.length}</span></button>`).join('')}
    </div>
    <div class="vz-xl">${cols.map((c, k) => `<div class="${k === 0 ? 'vz-today' : ''}"><b>${c.d.getDate()}</b><small>${k === 0 ? 'today' : WD[c.d.getDay()]}</small></div>`).join('')}</div>`;

  /* 2. status breakdown */
  const done = items.filter(i => i.completedAt);
  const onTime = done.filter(i => +new Date(i.completedAt) <= +due(i)).length, late = done.length - onTime;
  const started = act.filter(i => +due(i) >= now && prog(i) > 0).length;
  const notStarted = act.filter(i => +due(i) >= now && prog(i) === 0).length;
  const st = [['Done on time', onTime, 'var(--ok)'], ['Done late', late, 'var(--med)'], ['In progress', started, 'var(--sb)'], ['Not started', notStarted, 'var(--lo)'], ['Overdue', over, 'var(--hi)']].filter(s => s[1] > 0);
  const all = st.reduce((s, x) => s + x[1], 0) || 1;
  const pct = done.length ? Math.round(onTime / done.length * 100) : null;
  // Plain facts about what the student has finished. No run lengths, no "best", nothing that rewards or
  // punishes a day without activity (Cycle 7).
  const latest = done.slice().sort((a, b) => +new Date(b.completedAt) - +new Date(a.completedAt))[0];
  const lc = latest && course(latest.courseId);
  const completedHtml = done.length
    ? `<div class="vz-stat"><b>${done.length}</b><span>deadline${done.length === 1 ? '' : 's'} completed</span></div>
       <div class="vz-last"><small>Most recent</small><b>${esc(latest.title || 'Untitled deadline')}</b><span>${lc ? esc(lc.code) + ' · ' : ''}${esc(fmtDate(new Date(latest.completedAt)))}</span></div>`
    : `<div class="vz-empty">Deadlines you complete will be listed here, whenever you get to them.</div>`;

  el.innerHTML = `<div class="panel vz-wide"><h2><span class="dot"></span>Next ${DAYS} days</h2>
      <div class="vz-sub">${nextN} due${over ? ` · <b>${over} overdue</b>` : ''} · click a day to open it in the calendar</div>
      ${lineChart}</div>
    <div class="panel"><h2><span class="dot"></span>Completed</h2>${completedHtml}</div>
    <div class="panel"><h2><span class="dot"></span>Status</h2>
      <div class="vz-stat"><b>${pct === null ? '—' : pct + '%'}</b><span>completed on time</span></div>
      <div class="vz-seg">${st.map(s => `<i style="flex:${s[1]};background:${s[2]}" title="${s[0]}: ${s[1]}"></i>`).join('')}</div>
      <div class="vz-legend">${st.map(s => `<div><i style="background:${s[2]}"></i><span>${s[0]}</span><b>${s[1]}</b></div>`).join('')}</div></div>`;
}

function renderSummary(){
  const now = Date.now(), P = D().prefs;
  const act = D().items.filter(i => !i.completedAt);
  const up = act.filter(i => +due(i) >= now).sort((a,b) => due(a)-due(b));
  const w = up.filter(i => +due(i) < now + 7*DAY);
  const tc = {}; w.forEach(i => tc[i.type] = (tc[i.type] || 0) + 1);
  const br = Object.keys(tc).map(t => `<div>${tc[t]} ${esc(plural(t.toLowerCase(), tc[t]))}</div>`).join('') || '<div style="color:var(--muted)">Nothing due this week</div>';
  const urg = up.filter(i => +due(i) < now + P.urgentH*36e5).length;
  const avg = act.length ? Math.round(act.reduce((s,i) => s + prog(i), 0) / act.length) : 0;
  const n = up[0], nc = n && course(n.courseId);
  $('dlSummary').innerHTML = `<h2><span class="dot"></span>Upcoming Workload</h2>
    <div style="font-size:0.75rem;color:var(--muted)">Next 7 days</div>
    <div class="dl-big">${w.length} deadline${w.length === 1 ? '' : 's'}</div>
    <div style="font-size:0.82rem;margin-top:6px">${br}</div>
    <div class="dl-tiles">
      <div class="dl-tile"><b style="color:var(--med)">${urg}</b><span>urgent (under ${P.urgentH}h)</span></div>
      <div class="dl-tile"><b>${act.length}</b><span>incomplete</span></div>
      <div class="dl-tile"><b style="color:var(--hi)">${act.length - up.length}</b><span>overdue</span></div>
      <div class="dl-tile"><b style="color:var(--ok)">${up.length}</b><span>total upcoming</span></div>
    </div>
    <div class="progress-caption"><span>Overall progress (active)</span><span>${avg}%</span></div>
    <div class="progress-track"><div class="progress-fill" style="width:${avg}%"></div></div>
    ${n ? `<div class="dl-next" data-id="${n.id}"><div style="font-size:0.7rem;color:var(--muted)">Up next</div>
      <div class="dl-course" style="--cc:${cColor(nc)}">${nc ? esc(nc.code) : 'No course'}</div>
      <div class="dl-title" style="margin-bottom:4px">${esc(n.title)}</div>${cdHtml(n)}
      <div class="dl-pct">${prog(n)}% done</div></div>` : ''}`;
}

function renderToolbar(){
  const P = D().prefs, v = P.view, cnt = {};
  items().forEach(i => { const k = bucket(i); cnt[k] = (cnt[k] || 0) + 1; });
  const act = ['over','today','tomorrow','week','later'].reduce((s,k) => s + (cnt[k] || 0), 0);
  const sel = (k, opts, cur) => `<select data-f="${k}">${opts.map(o => `<option value="${esc(o[0])}" ${cur === o[0] ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
  const tabs = [['active','Active',act]].concat(['today','tomorrow','week','later','over','done'].map(k => [k, BK[k], cnt[k] || 0]));
  const nFilters = [F.course, F.type, F.prio, F.status].filter(Boolean).length + (F.sort && F.sort !== 'due' ? 1 : 0);
  $('dlToolbar').innerHTML =
    `<div class="dl-views">${[['list','☰ List'],['calendar','▦ Calendar']].map(x => `<button type="button" class="btn small ${v === x[0] ? 'on' : ''}" data-v="${x[0]}" aria-pressed="${v === x[0]}">${x[1]}</button>`).join('')}
      <div class="dl-sortwrap">
        <button type="button" class="btn small ghost dl-sortbtn" data-sortbtn aria-haspopup="true" aria-expanded="${sortOpen}">Sort by${nFilters ? ` (${nFilters})` : ''} ▾</button>
        <div class="dl-sortpop" role="dialog" aria-label="Sort and filter" ${sortOpen ? '' : 'hidden'}>
          <label>Course ${sel('course', [['','All courses']].concat(D().courses.map(c => [c.id, c.code])), F.course)}</label>
          <label>Order ${sel('sort', [['due','Soonest'],['dueDesc','Latest'],['prio','Priority'],['course','Course'],['type','Type'],['progress','Progress']], F.sort)}</label>
          <label>Priority ${sel('prio', [['','Any priority'],['high','High'],['medium','Medium'],['low','Low']], F.prio)}</label>
          <label>Type ${sel('type', [['','All types']].concat(types().map(t => [t, t])), F.type)}</label>
          <label>Status ${sel('status', [['','Any status'],['none','Not started'],['part','In progress'],['done','Completed']], F.status)}</label>
        </div>
      </div>
    </div>` +
    (v !== 'list' ? `<div class="dl-filters"><label><input type="checkbox" data-sd ${F.showDone ? 'checked' : ''}> Show completed</label></div>` : '');
}

function card(it){
  const c = course(it.courseId), d = due(it), p = it.completedAt ? 100 : prog(it), pr = PRIO[it.priority];
  return `<div class="dl-card ${it.completedAt ? 'done' : ''}" data-id="${it.id}" style="--cc:${cColor(c)}">
    <button type="button" class="dl-check" data-done="${it.id}" title="${it.completedAt ? 'Reopen' : 'Mark complete'}" aria-label="${it.completedAt ? 'Reopen' : 'Mark complete'}: ${esc(it.title)}">${it.completedAt ? '✓' : ''}</button>
    <div class="dl-main">
      <div class="dl-course">${c ? esc(c.code) + (c.name ? ' — ' + esc(c.name) : '') : 'No course'}</div>
      <div class="dl-title">${esc(it.title)}</div>
      <div class="dl-meta"><span class="dl-tag">${esc(it.type)}</span><span class="dl-tag dl-prio" style="color:${pr.c};background:${pr.c}1f;border-color:${pr.c}66">${pr.l}</span>${it.seriesId ? '<span class="dl-tag">🔁 repeats</span>' : ''}</div>
      <div class="dl-time">${cdHtml(it)} · Due ${fmtDate(d)} · ${fmtTime(d)}</div>
      <div class="dl-bar"><i style="width:${p}%"></i></div><div class="dl-pct">Progress: ${p}%</div>
    </div>
    <button class="icon-btn danger dl-del" data-del="${it.id}" title="Delete deadline" aria-label="Delete deadline">✕</button></div>`;
}

function renderContent(){
  const v = D().prefs.view;
  $('dlContent').innerHTML = v === 'timeline' ? timelineView() : v === 'calendar' ? calendarView() : listView();
}

function listView(){
  const g = {}; items().forEach(i => (g[bucket(i)] = g[bucket(i)] || []).push(i));
  const order = F.bucket === 'active' ? ['over','today','tomorrow','week','later'] : [F.bucket];
  const html = order.filter(k => g[k]).map(k => `<div class="dl-group"><h3 class="${k}">${BK[k]} <span>${g[k].length}</span></h3>${g[k].map(card).join('')}</div>`).join('');
  return html || (D().items.length ? `<div class="dl-empty">${Voice.EMPTY.deadlinesFiltered}</div>` : `<div class="dl-empty"><b>${Voice.EMPTY.deadlines.title}</b><br>${Voice.EMPTY.deadlines.text}</div>`);
}

function timelineView(){
  const now = Date.now(), end = +sod(new Date()) + (+D().prefs.period + 1) * DAY, start = +sod(new Date());
  const its = items().filter(i => i.completedAt ? (F.showDone && +due(i) >= start && +due(i) < end) : +due(i) < end).sort((a,b) => due(a)-due(b));
  const nowRow = `<div class="tl-now">NOW · ${fmtDate(new Date())} ${fmtTime(new Date())}</div>`;
  let html = '', last = null, nowDone = false;
  its.forEach(it => {
    const d = due(it), t = +d;
    if (!nowDone && t > now){ html += nowRow; nowDone = true; last = null; }
    const key = dstr(d);
    if (key !== last){
      if (last && t > now){ const gap = Math.round((sod(d) - sod(new Date(last + 'T00:00'))) / DAY) - 1; if (gap > 0) html += `<div class="tl-gap">${gap} free day${gap > 1 ? 's' : ''}</div>`; }
      const n = dayDiff(d);
      html += `<div class="tl-day ${t < now && !it.completedAt ? 'over' : ''}">${n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : ''} ${fmtDay(d, 'short', 'short')}${t < now && !it.completedAt ? ' · overdue' : ''}</div>`;
      last = key;
    }
    const c = course(it.courseId);
    html += `<div class="tl-item ${it.completedAt ? 'done' : ''}" data-id="${it.id}" style="--cc:${cColor(c)}">
      <button class="icon-btn danger dl-del" data-del="${it.id}" title="Delete deadline" aria-label="Delete deadline">✕</button>
      <div class="dl-course">${c ? esc(c.code) : 'No course'} · ${esc(it.type)} · ${fmtTime(d)}</div>
      <div class="dl-title" style="margin:2px 0">${esc(it.title)}</div>
      <div class="dl-time">${cdHtml(it)} · ${it.completedAt ? 100 : prog(it)}% done</div></div>`;
  });
  if (!nowDone) html += nowRow;
  return `<div style="font-size:0.78rem;color:var(--muted);margin-bottom:8px">Overdue items appear above the current-time marker; upcoming ones below.</div><div class="tl">${html}</div>`;
}

function calendarView(){
  const y = calMonth.getFullYear(), m = calMonth.getMonth(), off = new Date(y, m, 1).getDay(), dim = new Date(y, m + 1, 0).getDate();
  const by = {}; items().filter(i => F.showDone || !i.completedAt).forEach(i => (by[dstr(due(i))] = by[dstr(due(i))] || []).push(i));
  const todayKey = dstr(new Date()); let cells = '';
  for (let i = 0; i < Math.ceil((off + dim) / 7) * 7; i++){
    const day = i - off + 1;
    if (day < 1 || day > dim){ cells += '<div class="cal-cell blank"></div>'; continue; }
    const key = `${y}-${pad(m+1)}-${pad(day)}`, list = by[key] || [];
    cells += `<div class="cal-cell ${key === todayKey ? 'today' : ''} ${key === calSel ? 'sel' : ''}" data-day="${key}"><div class="cal-num">${day}</div>` +
      list.slice(0,3).map(it => { const c = course(it.courseId); return `<button class="cal-chip ${it.completedAt ? 'done' : +due(it) < Date.now() ? 'over' : ''}" data-id="${it.id}" style="--cc:${cColor(c)}">${esc(c ? c.code + ' ' : '')}${esc(it.title)}</button>`; }).join('') +
      (list.length > 3 ? `<div class="cal-more">+${list.length - 3} more</div>` : '') + '</div>';
  }
  const sel = calSel && (by[calSel] || []);
  return `<div class="cal-head"><button class="btn small ghost" data-cm="-1" aria-label="Previous month"><span aria-hidden="true">‹</span></button><b>${calMonth.toLocaleDateString('en-US', {month:'long', year:'numeric'})}</b>
      <span><button class="btn small ghost" data-cm="0">Today</button> <button class="btn small ghost" data-cm="1" aria-label="Next month"><span aria-hidden="true">›</span></button></span></div>
    <div class="cal-grid">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => `<div class="cal-wd">${d}</div>`).join('')}${cells}</div>
    ${calSel ? `<div class="dl-group"><h3>${fmtDay(new Date(calSel + 'T00:00'), 'long', 'long')}
      <button class="btn small" data-addday="${calSel}">+ Add here</button></h3>${sel.length ? sel.map(card).join('') : '<div class="dl-empty" style="padding:14px">Nothing due this day.</div>'}</div>` : '<div class="hint" style="margin-top:10px">Click a day to see its deadlines, or a deadline to open its details.</div>'}`;
}

/* ---------- modal helpers ---------- */
let modalOpener = null, modalAnchor = null, lblSeq = 0;
// Older field markup uses <label> next to a control without a for= link. Tie them together here so every field has a real name.
function linkLabels(root){
  root.querySelectorAll('label:not([for]):not([id])').forEach(l => {
    if (l.querySelector('input,select,textarea') || l.closest('.px-opt,.px-check')) return;
    const nx = l.nextElementSibling; if (!nx) return;
    if (nx.matches('input,select,textarea')){ if (!nx.id) nx.id = 'dlc' + (++lblSeq); l.setAttribute('for', nx.id); return; }
    l.id = 'dll' + (++lblSeq);                                   // a group of controls (chips, subtasks): the label names the group
    nx.setAttribute('role', 'group'); if (!nx.hasAttribute('aria-labelledby')) nx.setAttribute('aria-labelledby', l.id);
  });
}
function openModal(html){
  const m = $('dlModal'), box = m.querySelector('.dl-mbox'), b = $('dlMbody');
  if (!m.classList.contains('open')){                                          // where focus returns to on close
    modalAnchor = window.GradacusFocus ? window.GradacusFocus.capture() : null;
    modalOpener = document.activeElement;
  }
  b.innerHTML = html; b.onclick = b.onchange = b.oninput = b.onkeydown = null;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
  const h = b.querySelector('h2');
  if (h){ h.id = 'dlMTitle'; h.tabIndex = -1; box.setAttribute('aria-labelledby', 'dlMTitle'); }
  linkLabels(b);
  m.classList.add('open'); document.body.style.overflow = 'hidden';
  if (!box.contains(document.activeElement)) (h || box).focus({ preventScroll: true });
  return b;
}
function closeModal(){
  $('dlModal').classList.remove('open'); $('dlMbody').innerHTML = ''; document.body.style.overflow = '';
  const o = modalOpener, a = modalAnchor; modalOpener = null; modalAnchor = null;
  if (window.GradacusFocus && a) window.GradacusFocus.restore(a);
  else if (o && o.focus && document.contains(o)) o.focus();
}
function armed(b, label){
  if (b.dataset.arm) return true;
  b.dataset.arm = 1; const old = b.textContent; b.textContent = label || 'Confirm?'; b.classList.add('armed');
  setTimeout(() => { delete b.dataset.arm; b.textContent = old; b.classList.remove('armed'); }, 3000);
  return false;
}
function remWidget(id, list, onChange){
  const el = $(id);
  const paint = () => {
    const custom = list.filter(m => !PRESETS.includes(m)).sort((a,b) => b-a);
    el.innerHTML = PRESETS.map(m => `<button type="button" class="dl-chip ${list.includes(m) ? 'on' : ''}" data-rm="${m}" aria-pressed="${list.includes(m)}">${remLabel(m)} before</button>`).join('') +
      custom.map(m => `<button type="button" class="dl-chip on" data-rx="${m}" aria-label="Remove reminder: ${remLabel(m)} before">${remLabel(m)} before <span aria-hidden="true">✕</span></button>`).join('') +
      `<div style="display:flex;gap:6px;margin-top:4px;align-items:center"><input type="number" min="1" value="2" data-rn aria-label="Custom reminder amount" style="width:70px"><select data-ru aria-label="Custom reminder unit" style="width:auto"><option value="60">hours</option><option value="1">minutes</option><option value="1440">days</option></select><button type="button" class="btn small ghost" data-radd>+ Custom</button></div>`;
  };
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.rm){ const m = +b.dataset.rm, i = list.indexOf(m); i < 0 ? list.push(m) : list.splice(i, 1); }
    else if (b.dataset.rx){ list.splice(list.indexOf(+b.dataset.rx), 1); }
    else if (b.dataset.radd){ const v = Math.round(+el.querySelector('[data-rn]').value * +el.querySelector('[data-ru]').value); if (v > 0 && !list.includes(v)) list.push(v); }
    else return;
    paint(); if (onChange) onChange();
  };
  paint();
}

/* ---------- add / edit form ---------- */
function openForm(it, pre){
  pre = pre || {}; const x = it || {};
  const d0 = x.due ? new Date(x.due) : null;
  const v = { title: x.title != null ? x.title : (pre.title || ''), courseId: x.courseId || pre.courseId || '', type: x.type || pre.type || 'Assignment',
    date: d0 ? dstr(d0) : (pre.date || ''), time: d0 ? tstr(d0) : (pre.time || '23:59'), prio: x.priority || pre.priority || 'medium', notes: x.notes || '', prog: x.progress || 0 };
  const subs = (x.subtasks || []).map(s => Object.assign({}, s));
  const rem = (x.reminders || D().prefs.defRem).slice();
  const nc = pre.newCourse;
  const b = openModal(`${pre.note ? `<div class="dl-note">${pre.note}</div>` : ''}<h2>${it ? 'Edit deadline' : 'Add deadline'}</h2>
    <div class="field"><label>Title</label><input type="text" id="f_title" value="${esc(v.title)}" placeholder="e.g. Assignment 2"></div>
    <div class="field-row"><div class="field"><label>Course</label><select id="f_course"><option value="">No course</option>${D().courses.map(c => `<option value="${c.id}" ${v.courseId === c.id ? 'selected' : ''}>${esc(c.code)}${c.name ? ' — ' + esc(c.name) : ''}</option>`).join('')}<option value="__new" ${nc ? 'selected' : ''}>+ New course…</option></select></div>
      <div class="field"><label>Type</label><select id="f_type">${types().map(t => `<option ${v.type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}<option value="__new">+ New type…</option></select></div></div>
    <div class="field-row" id="f_newc" style="display:${nc ? 'flex' : 'none'}"><div class="field"><label>New course code</label><input type="text" id="f_ccode" value="${esc(nc ? nc.code : '')}" placeholder="CSE422"></div><div class="field"><label>Course name</label><input type="text" id="f_cname" value="${esc(nc ? nc.name : '')}" placeholder="Artificial Intelligence"></div></div>
    <div class="field" id="f_newt" style="display:none"><label>New type name</label><input type="text" id="f_tnew" placeholder="e.g. Lab report"></div>
    <div class="field-row"><div class="field"><label>Due date</label><input type="date" id="f_date" value="${v.date}"></div><div class="field"><label>Due time</label><input type="time" id="f_time" value="${v.time}"></div>
      <div class="field"><label>Priority</label><select id="f_prio">${Object.keys(PRIO).map(k => `<option value="${k}" ${v.prio === k ? 'selected' : ''}>${PRIO[k].l}</option>`).join('')}</select></div></div>
    ${it ? `<div class="field"><label>Progress: <span id="f_pv">${v.prog}%</span></label><input type="range" id="f_prog" min="0" max="100" step="5" value="${v.prog}"><div class="hint" id="f_ph"></div></div>` : '<div class="hint" style="margin:-6px 0 14px">Progress is calculated from your subtasks. Add some below to track it.</div>'}
    <div class="field"><label>Subtasks</label><div id="f_subs"></div><div style="display:flex;gap:8px;margin-top:8px"><input type="text" id="f_subin" placeholder="Add a subtask…"><button class="btn small" id="f_subadd" type="button">Add</button></div></div>
    <div class="field"><label>Reminders</label><div id="f_rem"></div><div class="hint">${reminderHint()}</div></div>
    <div class="field"><label>Notes</label><textarea id="f_notes" placeholder="Optional notes">${esc(v.notes)}</textarea></div>
    ${it && it.seriesId ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="f_series"> Apply title, course, type, priority, time, notes &amp; reminders to later items in this series</label>` : ''}
    <div class="row-actions" style="justify-content:flex-end;margin-top:8px"><button class="btn ghost" id="f_cancel" type="button">Cancel</button><button class="btn" id="f_save" type="button">Save</button></div>`);
  const paintSubs = () => {
    $('f_subs').innerHTML = subs.map((s, i) => `<div class="dl-sub ${s.done ? 'done' : ''}"><input type="checkbox" data-sub="${i}" aria-label="Subtask ${i + 1} done" ${s.done ? 'checked' : ''}><input type="text" data-st="${i}" aria-label="Subtask ${i + 1}" value="${esc(s.text)}"><button class="icon-btn" data-sx="${i}" type="button" aria-label="Remove subtask ${i + 1}">✕</button></div>`).join('');
    if ($('f_prog')){
      $('f_prog').disabled = subs.length > 0;
      $('f_ph').textContent = subs.length ? `Calculated from subtasks: ${Math.round(subs.filter(s => s.done).length / subs.length * 100)}%` : 'Drag to set progress, or add subtasks to calculate it automatically.';
    }
  };
  const addSub = () => { const i = $('f_subin'), t = i.value.trim(); if (!t) return; subs.push({ id: uid(), text: t, done: false }); i.value = ''; paintSubs(); i.focus(); };
  remWidget('f_rem', rem); paintSubs();
  b.onchange = e => {
    if (e.target.id === 'f_course') $('f_newc').style.display = e.target.value === '__new' ? 'flex' : 'none';
    if (e.target.id === 'f_type') $('f_newt').style.display = e.target.value === '__new' ? 'block' : 'none';
    if (e.target.dataset.sub !== undefined){ subs[+e.target.dataset.sub].done = e.target.checked; paintSubs(); }
  };
  b.oninput = e => {
    if (e.target.id === 'f_prog') $('f_pv').textContent = e.target.value + '%';
    if (e.target.dataset.st !== undefined) subs[+e.target.dataset.st].text = e.target.value;
  };
  b.onkeydown = e => { if (e.key === 'Enter' && e.target.id === 'f_subin'){ e.preventDefault(); addSub(); } };
  b.onclick = e => {
    const btn = e.target.closest('button'); if (!btn) return;
    if (btn.id === 'f_cancel') closeModal();
    else if (btn.id === 'f_subadd') addSub();
    else if (btn.dataset.sx !== undefined){ subs.splice(+btn.dataset.sx, 1); paintSubs(); }
    else if (btn.id === 'f_save') save();
  };
  function save(){
    const title = $('f_title').value.trim(), date = $('f_date').value, time = $('f_time').value || '23:59';
    if (!title || !date){ formError(!title ? 'f_title' : 'f_date', !title ? 'Add a title to save this deadline.' : 'Choose a due date to save this deadline.'); return; }
    let courseId = $('f_course').value;
    if (courseId === '__new'){
      const code = $('f_ccode').value.trim().toUpperCase(); if (!code){ formError('f_ccode', 'Add a course code, or choose \u201cNo course\u201d.'); return; }
      let c = D().courses.find(c => c.code === code);
      if (!c){ c = { id: uid(), code, name: $('f_cname').value.trim(), color: COLORS[D().courses.length % COLORS.length] }; D().courses.push(c); }
      courseId = c.id;
    }
    let type = $('f_type').value;
    if (type === '__new'){
      type = $('f_tnew').value.trim(); if (!type){ formError('f_tnew', 'Add a name for the new deadline type.'); return; }
      const ex = types().find(t => t.toLowerCase() === type.toLowerCase());
      if (ex) type = ex; else D().customTypes.push(type);
    }
    const dueStr = `${date}T${time}`;
    const base = { title, courseId: courseId || null, type, priority: $('f_prio').value, notes: $('f_notes').value.trim(), reminders: rem.slice().sort((a,b) => b-a),
      subtasks: subs.filter(s => s.text.trim()).map(s => ({ id: s.id || uid(), text: s.text.trim(), done: !!s.done })), progress: $('f_prog') ? +$('f_prog').value : (it ? it.progress || 0 : 0) };
    if (it){
      Object.assign(it, base, { due: dueStr });
      if ($('f_series') && $('f_series').checked) D().items.forEach(o => {
        if (o !== it && o.seriesId === it.seriesId && !o.completedAt && +due(o) > +due(it)){
          Object.assign(o, { title, courseId: base.courseId, type, priority: base.priority, notes: base.notes, reminders: base.reminders.slice() });
          o.due = dstr(due(o)) + 'T' + time;
        }
      });
    } else {
      const o = Object.assign({}, base, { id: uid(), due: dueStr, seriesId: null, completedAt: null, createdAt: new Date().toISOString(),
        reminders: base.reminders.slice(), subtasks: base.subtasks.map(s => ({ id: uid(), text: s.text, done: s.done })) });
      D().items.push(o);
    }
    commit(); closeModal(); showToast(it ? 'Deadline updated.' : 'Deadline added.');
  }
  setTimeout(() => $('f_title').focus(), 30);
  // One clear message, tied to the field it is about, announced to screen readers and focused.
  function formError(fieldId, msg){
    b.querySelectorAll('[aria-invalid]').forEach(n => { n.removeAttribute('aria-invalid'); n.removeAttribute('aria-describedby'); });
    let box = $('f_err');
    if (!box){ box = document.createElement('div'); box.id = 'f_err'; box.className = 'dl-err'; box.setAttribute('role', 'alert'); b.querySelector('.row-actions').before(box); }
    box.textContent = msg;
    const f = $(fieldId); f.setAttribute('aria-invalid', 'true'); f.setAttribute('aria-describedby', 'f_err'); f.focus();
  }
}

/* ---------- details ---------- */
function openDetails(id){
  const it = find(id); if (!it) return closeModal();
  const c = course(it.courseId), d = due(it), p = it.completedAt ? 100 : prog(it), pr = PRIO[it.priority], hasSub = it.subtasks.length;
  const b = openModal(`<h2>${esc(it.title)}</h2>
    <div class="dl-course" style="--cc:${cColor(c)}">${c ? esc(c.code) + (c.name ? ' — ' + esc(c.name) : '') : 'No course'}</div>
    <div class="dl-meta" style="margin:10px 0"><span class="dl-tag">${esc(it.type)}</span><span class="dl-tag" style="color:${pr.c}">${pr.l} priority</span>${it.seriesId ? '<span class="dl-tag">🔁 repeating</span>' : ''}</div>
    <div class="field-row"><div class="stat" style="flex:1"><div class="label">Due</div><div style="font-size:0.95rem">${fmtDate(d)} · ${fmtTime(d)}</div></div>
      <div class="stat" style="flex:1"><div class="label">${it.completedAt ? 'Status' : 'Time remaining'}</div><div style="font-size:0.95rem">${cdHtml(it)}</div></div></div>
    <div class="field" style="margin-top:16px"><div class="progress-caption" style="margin:0 0 6px"><span>Overall progress</span><span>${p}%</span></div>
      <div class="progress-track" style="margin:0"><div class="progress-fill" style="width:${p}%"></div></div>
      ${hasSub ? '' : `<input type="range" data-prog min="0" max="100" step="5" value="${it.progress || 0}" style="margin-top:10px" ${it.completedAt ? 'disabled' : ''}>`}</div>
    <div class="field"><label>Subtasks ${hasSub ? `(${it.subtasks.filter(s => s.done).length}/${hasSub})` : ''}</label>
      ${it.subtasks.map(s => `<div class="dl-sub ${s.done ? 'done' : ''}"><input type="checkbox" data-tg="${s.id}" aria-label="Done: ${esc(s.text)}" ${s.done ? 'checked' : ''}><span class="t">${esc(s.text)}</span><button class="icon-btn" data-rs="${s.id}" type="button" aria-label="Remove subtask: ${esc(s.text)}">✕</button></div>`).join('') || '<div class="hint">No subtasks yet — break this deadline into smaller steps to track progress automatically.</div>'}
      <div style="display:flex;gap:8px;margin-top:8px"><input type="text" id="d_sub" placeholder="Add a subtask…"><button class="btn small" data-addsub>Add</button></div></div>
    ${it.notes ? `<div class="field"><label>Notes</label><div style="white-space:pre-wrap;font-size:0.88rem">${esc(it.notes)}</div></div>` : ''}
    ${it.completedAt ? '<div class="hint">This deadline has been completed.</div>' : ''}
    ${it.reminders.length ? `<div class="hint">Reminders: ${it.reminders.map(remLabel).join(', ')} before</div>` : ''}
    <div class="row-actions" style="justify-content:flex-end;margin-top:16px;flex-wrap:wrap">
      <button class="btn small ghost" data-edit>Edit</button>
      <button class="btn small ghost" data-del>Delete</button>
      ${it.seriesId ? '<button class="btn small ghost" data-delall>Delete this &amp; future</button>' : ''}
      <button class="btn small ${it.completedAt ? 'ghost' : ''}" data-fin>${it.completedAt ? 'Reopen' : '✓ Mark complete'}</button></div>`);
  const again = (focus) => { commit(); openDetails(id); if (focus) $('d_sub').focus(); };
  const addSub = () => { const t = $('d_sub').value.trim(); if (!t) return; it.subtasks.push({ id: uid(), text: t, done: false }); again(true); };
  b.onchange = e => { if (e.target.dataset.tg){ const s = it.subtasks.find(s => s.id === e.target.dataset.tg); s.done = e.target.checked; again(); } };
  b.oninput = e => { if (e.target.dataset.prog !== undefined){ it.progress = +e.target.value; saveState(); renderSummary(); renderContent(); b.querySelector('.progress-fill').style.width = it.progress + '%'; b.querySelector('.progress-caption span:last-child').textContent = it.progress + '%'; } };
  b.onkeydown = e => { if (e.key === 'Enter' && e.target.id === 'd_sub'){ e.preventDefault(); addSub(); } };
  b.onclick = e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.rs){ it.subtasks = it.subtasks.filter(s => s.id !== t.dataset.rs); again(); }
    else if (t.dataset.addsub !== undefined) addSub();
    else if (t.dataset.edit !== undefined) openForm(it);
    else if (t.dataset.fin !== undefined){ toggleDone(id); openDetails(id); }
    else if (t.dataset.del !== undefined){ if (!armed(t)) return; D().items = D().items.filter(o => o.id !== id); commit(); closeModal(); showToast('Deadline deleted.'); }
    else if (t.dataset.delall !== undefined){ if (!armed(t)) return; D().items = D().items.filter(o => o.id !== id && !(o.seriesId === it.seriesId && +due(o) > +due(it))); commit(); closeModal(); showToast('This deadline and its future occurrences were deleted.'); }
  };
}
function toggleDone(id){
  const it = find(id); if (!it) return;
  it.completedAt = it.completedAt ? null : new Date().toISOString();
  commit(); showToast(it.completedAt ? Voice.completedToast(it.title, D().items.filter(x => !x.completedAt).length) : Voice.reopenedToast(it.title));
}

/* ---------- courses / types / preferences ---------- */
function openSettings(){
  const P = D().prefs, cs = D().courses, G = window.gradacusPrefs;
  const inApp = G ? G.get('inAppDays') : 7;
  const name = state.profile && state.profile.preferredName || '';
  // Reminders: the choices already live in state.deadlines.prefs (the reminder service reads them), so they are shown
  // here, in the same place as the other preferences, and nowhere else. Two channels, named plainly.
  const remindersHtml = `<fieldset class="px-group"><legend>Reminders</legend>
      <p class="px-hint">Reminders reach you in two ways: in the Notifications panel inside Gradacus, and by email.</p>
      <div class="px-sub"><h4>Inside Gradacus</h4>
        <div class="px-row">
          <div class="field"><label for="px-inAppDays">Upcoming deadlines in Notifications</label><select id="px-inAppDays" name="px-inAppDays">${[[0, 'Don\u2019t list upcoming deadlines'], [3, 'Due within 3 days'], [7, 'Due within 7 days'], [14, 'Due within 14 days']].map(o => `<option value="${o[0]}" ${inApp === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></div>
          <div class="field"><label for="s_urg">Mark as urgent when due within</label><select id="s_urg">${[24, 48, 72].map(h => `<option value="${h}" ${P.urgentH === h ? 'selected' : ''}>${h} hours</option>`).join('')}</select></div>
        </div>
        <div class="hint">Deadlines that have passed stay in Notifications until you complete them.</div></div>
      <div class="px-sub"><h4>By email</h4>
        <label class="px-check"><input type="checkbox" id="s_email" data-emailrem ${P.emailRem && !isGuest ? 'checked' : ''} ${isGuest ? 'disabled' : ''}>
          <span class="px-opt-body"><b>Email me deadline reminders</b><small id="s_emailhint">${isGuest ? 'Log in to receive email reminders.' : (P.emailRem === false ? 'Off. No reminder emails will be sent.' : `Sent to ${currentUser && currentUser.email ? esc(currentUser.email) : 'your account address'}, even when this page is closed.`)}</small></span></label>
        <div class="field" style="margin-top:12px"><label id="s_rem_l">Default reminder times for new deadlines</label><div id="s_rem" role="group" aria-labelledby="s_rem_l"></div></div>
      </div></fieldset>`;
  const b = openModal(`<h2>Settings</h2>
    ${G ? G.sectionHtml({ name, guest: isGuest, remindersHtml }) : remindersHtml}
    <section class="px-section" aria-labelledby="pxCoursesTitle"><h3 id="pxCoursesTitle">Courses and deadline types</h3>
    <fieldset class="px-group"><legend>Your courses</legend>
      ${cs.map(c => `<div class="dl-sub"><span aria-hidden="true" style="width:12px;height:12px;border-radius:50%;background:${cColor(c)};flex-shrink:0"></span><input type="text" data-cc="${c.id}" aria-label="Course code" value="${esc(c.code)}" style="width:110px"><input type="text" data-cn="${c.id}" aria-label="Name for ${esc(c.code)}" value="${esc(c.name)}" placeholder="Course name"><button type="button" class="icon-btn danger" data-dc="${c.id}" title="Delete course" aria-label="Delete course ${esc(c.code)}">✕</button></div>`).join('') || '<div class="hint">No courses yet.</div>'}
      <div style="display:flex;gap:8px;margin-top:8px"><input type="text" id="s_code" aria-label="New course code" placeholder="Code" style="width:110px"><input type="text" id="s_name" aria-label="New course name" placeholder="Course name"><button type="button" class="btn small" data-addc>Add</button></div>
      <button type="button" class="btn small ghost" data-imp style="margin-top:8px">Import courses from my Degree Roadmap</button></fieldset>
    <fieldset class="px-group"><legend>Deadline types</legend>
      ${BASE.map(t => `<span class="dl-chip">${esc(t)}</span>`).join('')}${D().customTypes.map((t, i) => `<button type="button" class="dl-chip on" data-dt="${i}" title="Delete type" aria-label="Delete type ${esc(t)}">${esc(t)} <span aria-hidden="true">✕</span></button>`).join('')}
      <div style="display:flex;gap:8px;margin-top:4px"><input type="text" id="s_type" aria-label="New deadline type" placeholder="New type, e.g. Lab report"><button type="button" class="btn small" data-addt>Add</button></div></fieldset>
    </section>
    <section class="px-section px-data" aria-labelledby="pxDataTitle"><h3 id="pxDataTitle">Your data</h3>
      <p class="px-hint">${isGuest ? 'Guest records are stored only in this browser, on this device. Clearing browser data, or opening Gradacus on another device or browser, means they are not there. Create an account to keep them safe across devices.' : 'Your records are saved to your account and follow you to other devices. The saving status at the top tells you whether the latest changes are confirmed.'}</p>
      <p class="px-hint">The download is one file with your courses, grades, roadmap, deadlines, preferences and profile. It does not contain your password.</p>
      <button type="button" class="btn small" data-export>Download my records</button>
      <fieldset class="px-group px-danger"><legend>${isGuest ? 'Remove records from this device' : 'Delete account'}</legend>
        ${isGuest
          ? '<p class="px-hint">Permanently removes the guest records stored in this browser. This cannot be undone. Download a copy first if you want one.</p><button type="button" class="btn small ghost" data-delguest>Remove records from this device</button>'
          : '<p class="px-hint">Permanently deletes your account and every record saved to it, including deadline reminders. This cannot be undone, and other devices will lose access. Records kept in guest mode on this device are not affected. Download a copy first if you want one.</p><div class="px-pw"><input type="password" id="s_delpw" autocomplete="current-password" aria-label="Your password, to confirm deleting your account" placeholder="Your password"><button type="button" class="btn small ghost" data-delacct>Delete account</button></div>'}
        <p class="px-msg" id="s_delmsg" role="status"></p></fieldset>
    </section>`);
  remWidget('s_rem', P.defRem, saveState);
  b.onchange = e => {
    const t = e.target;
    if (G && G.handle(t)) return;
    if (t.dataset.cc){ const c = course(t.dataset.cc); c.code = t.value.trim().toUpperCase() || c.code; commit(); }
    else if (t.dataset.cn){ course(t.dataset.cn).name = t.value.trim(); commit(); }
    else if (t.id === 's_urg'){ P.urgentH = +t.value; commit(); }
    else if (t.dataset.emailrem !== undefined){
      P.emailRem = t.checked; commit();
      const h = $('s_emailhint'); if (h) h.textContent = P.emailRem ? `Sent to ${currentUser && currentUser.email ? currentUser.email : 'your account address'}, even when this page is closed.` : 'Off. No reminder emails will be sent.';
      showToast(P.emailRem ? 'Deadline email reminders are on.' : 'Deadline email reminders are off.');
    }
  };
  b.onclick = e => {
    const t = e.target.closest('button'); if (!t) return;
    if (G && G.handleClick(t)) return;       // Cycle 13: dashboard layout buttons and "change display name"
    if (t.dataset.export !== undefined){ exportRecords(isGuest ? 'this-device' : 'account', null); return; }
    if (t.dataset.delguest !== undefined){
      if (!armed(t, 'Confirm: remove from this device')) return;
      clearGuest(); lastGuestWrite = null;
      state = freshState(); loadDefaultCoursesForProgram(state.program);
      rerenderAll(); closeModal(); showToast(Voice.SAVE.deleteGuestDone);
      return;
    }
    if (t.dataset.delacct !== undefined){
      if (!armed(t, 'Confirm: delete everything')) return;
      deleteAccount($('s_delpw').value, $('s_delmsg'), t);
      return;
    }
    if (t.dataset.pxReset !== undefined){
      if (!armed(t, 'Confirm: reset to defaults')) return;
      // The display and experience choices, plus the default reminder times and the "urgent" window. The email on/off
      // choice is left alone on purpose: switching email back on is never something a reset should do for them.
      if (G) G.reset(() => { P.defRem = [1440, 60]; P.urgentH = 48; });
      openSettings(); showToast('Your preferences are back to their defaults.');
    } else if (t.dataset.addc !== undefined){
      const code = $('s_code').value.trim().toUpperCase(); if (!code) return;
      if (!cs.some(c => c.code === code)) cs.push({ id: uid(), code, name: $('s_name').value.trim(), color: COLORS[cs.length % COLORS.length] });
      commit(); openSettings();
    } else if (t.dataset.dc){
      if (!armed(t)) return;
      D().items.forEach(i => { if (i.courseId === t.dataset.dc) i.courseId = null; });
      D().courses = cs.filter(c => c.id !== t.dataset.dc); commit(); openSettings();
    } else if (t.dataset.imp !== undefined){
      let n = 0;
      state.planner.semesters.forEach(s => s.codes.forEach(k => {
        const info = (typeof COURSE_DB !== 'undefined' && COURSE_DB[k]) || (state.customCourses || {})[k]; if (!info) return;
        const code = (info.code || k).toUpperCase();
        if (!cs.some(c => c.code === code)){ cs.push({ id: uid(), code, name: info.name || '', color: COLORS[cs.length % COLORS.length] }); n++; }
      }));
      commit(); openSettings(); showToast(n ? `Imported ${n} course${n > 1 ? 's' : ''} from your Degree Roadmap.` : 'No new courses to import from your Degree Roadmap.');
    } else if (t.dataset.addt !== undefined){
      const v = $('s_type').value.trim(); if (v && !types().some(x => x.toLowerCase() === v.toLowerCase())) D().customTypes.push(v);
      commit(); openSettings();
    } else if (t.dataset.dt !== undefined){
      const name = D().customTypes[+t.dataset.dt]; D().items.forEach(i => { if (i.type === name) i.type = 'Other'; });
      D().customTypes.splice(+t.dataset.dt, 1); commit(); openSettings();
    }
  };
}

/* ---------- quick add parser ---------- */
function parseQuick(txt){
  let s = ' ' + txt + ' ', m; const r = { priority: 'medium' }, now = new Date();
  const cut = re => { const x = s.match(re); if (x) s = s.replace(re, ' '); return x; };
  if ((m = cut(/\b([A-Za-z]{3})\s?-?(\d{3})\b/))) r.code = (m[1] + m[2]).toUpperCase();
  if (cut(/\b(urgent|high priority|important|asap)\b/i)) r.priority = 'high'; else if (cut(/\blow priority\b/i)) r.priority = 'low';
  let h = null, mi = 0;
  if ((m = cut(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?(?![a-z])/i))){ h = (+m[1] % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0); mi = +(m[2] || 0); }
  else if ((m = cut(/\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/))){ h = +m[1]; mi = +m[2]; }
  else if (cut(/\bnoon\b/i)) h = 12;
  else if (cut(/\b(?:midnight|end of (?:the )?day|eod)\b/i)){ h = 23; mi = 59; }
  const mk = (d, mo, y) => { let yr = y ? (+y < 100 ? 2000 + +y : +y) : now.getFullYear(), dt = new Date(yr, mo, d); if (!y && dt < sod(now)) dt = new Date(yr + 1, mo, d); return dt; };
  const MR = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
  let dt = null, wdIdx = r.wd !== undefined ? r.wd : null, nextMod = false;
  if ((m = cut(/\b(\d{4})-(\d{2})-(\d{2})\b/))) dt = new Date(+m[1], +m[2] - 1, +m[3]);
  else if ((m = cut(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MR + '(?:,?\\s+(\\d{4}))?\\b', 'i')))) dt = mk(+m[1], MON.indexOf(m[2].toLowerCase()), m[3]);
  else if ((m = cut(new RegExp('\\b' + MR + '\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b', 'i')))) dt = mk(+m[2], MON.indexOf(m[1].toLowerCase()), m[3]);
  else if ((m = cut(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))){ let a = +m[1], c = +m[2]; if (c > 12){ const t = a; a = c; c = t; } dt = mk(a, c - 1, m[3]); }
  else if (cut(/\b(today|tonight)\b/i)) dt = sod(now);
  else if (cut(/\btomorrow\b/i)){ dt = sod(now); dt.setDate(dt.getDate() + 1); }
  else if ((m = cut(/\bin\s+(\d+)\s+(day|week)s?\b/i))){ dt = sod(now); dt.setDate(dt.getDate() + +m[1] * (m[2].toLowerCase() === 'week' ? 7 : 1)); }
  else if (wdIdx === null && (m = cut(/\b(?:(next|this)\s+)?(sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|nesday|rsday|urday)?\b/i))){ wdIdx = WD.indexOf(m[2].toLowerCase()); nextMod = /next/i.test(m[1] || ''); }
  if (!dt && wdIdx !== null){
    dt = sod(now); let diff = (wdIdx - now.getDay() + 7) % 7;
    if (diff === 0 && (nextMod || r.rep)) diff = r.rep && !nextMod ? 0 : 7;
    dt.setDate(dt.getDate() + diff);
    if (diff === 0){ const t = new Date(dt); t.setHours(h === null ? 23 : h, h === null ? 59 : mi); if (t < now) dt.setDate(dt.getDate() + 7); }
  }
  r.assumed = [];
  if (h === null){ h = 23; mi = 59; if (dt) r.assumed.push('no time given — assumed 11:59 PM'); }
  r.time = `${pad(h)}:${pad(mi)}`; r.date = dt;
  const low = s.toLowerCase();
  r.type = types().find(t => t !== 'Other' && new RegExp('\\b' + t.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 's?\\b').test(low));
  if (!r.type) [['Presentation',/\b(presentation|pres|slides?)\b/],['Project',/\b(project|proj)\b/],['Quiz',/\bquiz(?:zes)?\b/],['Exam',/\b(exam|midterm|mid|final|test)\b/],['Assignment',/\b(assignment|asg|assign|homework|hw|lab)\b/]].some(x => x[1].test(low) && (r.type = x[0]));
  if (!r.type){ r.type = 'Assignment'; r.assumed.push('no type recognised — assumed Assignment'); }
  let title = s.replace(/\b(due|by|on|at|deadline)\b/gi, ' ').replace(/[,;]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!title || title.toLowerCase().replace(/s$/, '') === r.type.toLowerCase()) title = r.type;
  r.title = title.charAt(0).toUpperCase() + title.slice(1);
  if (!dt) r.assumed.push('no date found — please pick one');
  return r;
}
function quickAdd(){
  const txt = $('dlQuick').value.trim(); if (!txt) return;
  const r = parseQuick(txt), pre = { title: r.title, type: r.type, priority: r.priority, time: r.time, date: r.date ? dstr(r.date) : '' };
  const c = r.code && D().courses.find(c => c.code === r.code);
  if (c) pre.courseId = c.id;
  else if (r.code) pre.newCourse = { code: r.code, name: (typeof COURSE_DB !== 'undefined' && COURSE_DB[r.code] ? COURSE_DB[r.code].name : '') };
  const seen = [r.code ? 'course <b>' + esc(r.code) + '</b>' : '', 'type <b>' + esc(r.type) + '</b>', r.date ? 'due <b>' + esc(fmtDate(r.date)) + ' ' + esc(fmtTime(new Date(dstr(r.date) + 'T' + r.time))) + '</b>' : ''].filter(Boolean);
  pre.note = `Quick add understood: ${seen.join(' · ')}.${r.assumed.length ? '<br>Check: ' + r.assumed.map(esc).join('; ') + '.' : ''}<br>Review the details, then press Save to confirm.`;
  $('dlQuick').value = ''; openForm(null, pre);
}

/* ---------- wiring ---------- */
function init(){
  document.body.insertAdjacentHTML('beforeend', '<div class="dl-modal" id="dlModal"><div class="dl-mbox" tabindex="-1"><button type="button" class="icon-btn dl-x" id="dlClose" aria-label="Close">✕</button><div id="dlMbody"></div></div></div>');
  $('dlClose').onclick = closeModal;
  $('dlModal').addEventListener('mousedown', e => { if (e.target === $('dlModal')) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('dlModal').classList.contains('open')) closeModal(); });
  // keep keyboard focus inside the open dialog (shared trap, focus-restore.js)
  document.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || !$('dlModal').classList.contains('open') || document.querySelector('.rm-modal')) return;
    if (window.GradacusFocus) window.GradacusFocus.trap(e, $('dlModal').querySelector('.dl-mbox'));
  });
  $('dlAddBtn').onclick = () => openForm(null, {});
  $('dlSetBtn').onclick = openSettings;
  $('dlQuickBtn').onclick = quickAdd;
  $('dlQuick').addEventListener('keydown', e => { if (e.key === 'Enter') quickAdd(); });
  $('dlSummary').onclick = e => { const n = e.target.closest('[data-id]'); if (n) openDetails(n.dataset.id); };
  $('dlToolbar').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-sortbtn')){ sortOpen = !sortOpen; renderToolbar(); return; }
    if (b.dataset.v){ D().prefs.view = b.dataset.v; saveState(); render(); }
    else if (b.dataset.b){ F.bucket = b.dataset.b; if (F.status === 'done' && b.dataset.b !== 'done') F.status = ''; render(); }
  };
  $('dlToolbar').onchange = e => {
    const t = e.target;
    if (t.dataset.sd !== undefined) F.showDone = t.checked;
    else if (t.dataset.f === 'period'){ D().prefs.period = +t.value; saveState(); }
    else if (t.dataset.f){ F[t.dataset.f] = t.value; if (t.dataset.f === 'status') F.bucket = t.value === 'done' ? 'done' : (F.bucket === 'done' ? 'active' : F.bucket); }
    render();
  };
  document.addEventListener('click', e => { if (sortOpen && !e.target.closest('.dl-sortwrap')){ sortOpen = false; if (state.deadlines) renderToolbar(); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sortOpen){ sortOpen = false; renderToolbar(); } });
  $('dlViz').onclick = e => {
    const c = e.target.closest('[data-vday]'); if (!c) return;
    calSel = c.dataset.vday; calMonth = new Date(calSel + 'T00:00'); calMonth.setDate(1);
    D().prefs.view = 'calendar'; saveState(); render();
    $('dlContent').scrollIntoView({ behavior: smoothBehavior(), block:'start' });
  };
  $('dlContent').onclick = e => {
    const del = e.target.closest('[data-del]');
    if (del){ e.stopPropagation(); if (!armed(del)) return; D().items = D().items.filter(o => o.id !== del.dataset.del); commit(); showToast('Deadline deleted.'); return; }
    const chk = e.target.closest('[data-done]'); if (chk){ e.stopPropagation(); toggleDone(chk.dataset.done); return; }
    const cm = e.target.closest('[data-cm]');
    if (cm){ const k = +cm.dataset.cm; if (k) calMonth.setMonth(calMonth.getMonth() + k); else { calMonth = new Date(); calMonth.setDate(1); } renderContent(); return; }
    const ad = e.target.closest('[data-addday]'); if (ad){ openForm(null, { date: ad.dataset.addday }); return; }
    const it = e.target.closest('[data-id]'); if (it){ openDetails(it.dataset.id); return; }
    const day = e.target.closest('[data-day]'); if (day){ calSel = day.dataset.day; renderContent(); }
  };
  document.querySelectorAll('.nav-tab').forEach(t => t.addEventListener('click', () => { if (t.dataset.page === 'page-deadlines') render(); }));
  let tk = 0;
  setInterval(() => {
    if (!state.deadlines || typeof currentUser === 'undefined' || !(currentUser || isGuest) || !stateLoaded){ if ($('dlModal').classList.contains('open')) closeModal(); return; }
    tk++;
    document.querySelectorAll('.cd[data-due]').forEach(el => {
      const ms = +el.dataset.due - Date.now();
      el.textContent = cd(ms); el.classList.toggle('over', ms < 0); el.classList.toggle('soon', ms >= 0 && ms < D().prefs.urgentH * 36e5);
    });
    if (tk % 60 === 0 && $('page-deadlines').classList.contains('active') && !$('dlModal').classList.contains('open')){ renderSummary(); renderContent(); }
  }, 1000);
}

/* ---------- facts about the student's real records ---------- */
// One place that gathers the facts the dashboard greeting/message and progress recognition work from.
// Everything comes from real records; nothing here changes them.
function collectFacts(){
  if (!state) return null;
  if (!state.deadlines) ensure();
  const st = computeStats();
  const profile = state.profile && typeof state.profile === 'object' ? state.profile : null;
  const semNow = Number.isInteger(state.planner.currentSemester) && state.planner.currentSemester >= 1 ? state.planner.currentSemester : null;
  const activeRows = state.courses.filter(c => c.included && !c.replaced);
  const graded = activeRows.filter(c => gradeFromLetter(c.grade)).length;
  const hasStanding = st.cgpa !== null;
  const sems = (state.planner.semesters || []).slice().sort((x, y) => (x.number || 0) - (y.number || 0));
  const items = D().items;
  const open = items.filter(i => !i.completedAt);
  const nowMs = Date.now(), DC = window.GradacusDashboardCore, week = (DC ? DC.APPROACHING_DAYS : 7) * DAY;
  const dueMs = open.map(i => +due(i)).filter(isFinite);
  const gradedCode = code => state.courses.some(c => c.code === code && c.included && !c.replaced && gradeFromLetter(c.grade));
  const hasPriorInput = String(state.priorCgpa == null ? '' : state.priorCgpa) !== '' || String(state.priorCredits == null ? '' : state.priorCredits) !== '';
  const priorUsable = !isNaN(parseFloat(state.priorCgpa)) && parseFloat(state.priorCredits) > 0;
  const name = profile ? profile.preferredName : '';
  // Cycle 7: the real deadlines behind the counts, so messages can name them.
  const brief = (i, ms) => ({ title: i.title || 'Untitled deadline', course: (course(i.courseId) || {}).code || '', ms });
  const pastOpen = open.map(i => [i, +due(i)]).filter(x => isFinite(x[1]) && x[1] < nowMs).sort((a, b) => b[1] - a[1])[0];
  const nextOpen = open.map(i => [i, +due(i)]).filter(x => isFinite(x[1]) && x[1] >= nowMs).sort((a, b) => a[1] - b[1])[0];
  const lastDone = items.filter(i => i.completedAt && isFinite(+new Date(i.completedAt))).sort((a, b) => +new Date(b.completedAt) - +new Date(a.completedAt))[0];
  return {
    now: nowMs,
    nextOverdue: pastOpen ? brief(pastOpen[0], pastOpen[1]) : null,
    nextDue: nextOpen ? brief(nextOpen[0], nextOpen[1]) : null,
    lastCompleted: lastDone ? brief(lastDone, +new Date(lastDone.completedAt)) : null,
    name,
    hasProfileName: !!name,
    profileComplete: !!(name && semNow),
    semester: semNow,
    courseRows: activeRows.length,
    gradedCount: graded,
    hasStanding,
    priorPartial: hasPriorInput && !priorUsable,
    deadlines: {
      open: open.length,
      overdue: dueMs.filter(t => t < nowMs).length,
      approaching: dueMs.filter(t => t >= nowMs && t - nowMs <= week).length,
      completed: items.length - open.length,
      total: items.length
    },
    recentCompleted: items.filter(i => i.completedAt).sort((a, b) => +new Date(b.completedAt) - +new Date(a.completedAt)).slice(0, 3)
      .map(i => ({ title: i.title || 'Untitled deadline', course: (course(i.courseId) || {}).code || '', completedAt: i.completedAt })),
    plannedSemesters: sems.map(x => ({ number: x.number, total: x.codes.length, graded: x.codes.filter(gradedCode).length }))
  };
}
window.gradacusFacts = collectFacts;

/* ---------- dashboard page ---------- */
// Everything shown here comes from the student's real records. Unknown is shown as unknown ("--" and a short
// explanation), never as zero, and incomplete records are never presented as academic failure.
function dbRender(){
  const el = id => document.getElementById(id);
  if (!el('page-dashboard') || !state) return;
  ensure();
  const DC = window.GradacusDashboardCore;
  const EMPTY = DC ? DC.EMPTY : {};
  const st = computeStats();
  const required = parseFloat(state.program) || 136;
  const hasStanding = st.cgpa !== null;                       // at least one counted grade or prior record
  const pct = Math.min(100, Math.round((st.earnedCredits / required) * 100));
  const profile = state.profile && typeof state.profile === 'object' ? state.profile : null;
  const semNow = Number.isInteger(state.planner.currentSemester) && state.planner.currentSemester >= 1 ? state.planner.currentSemester : null;   // only a semester the student actually set

  el('dbCgpa').textContent = hasStanding ? st.cgpa.toFixed(2) : '--';
  el('dbCgpa').classList.toggle('dim', !hasStanding);
  const activeRows = state.courses.filter(c => c.included && !c.replaced);
  const graded = activeRows.filter(c => gradeFromLetter(c.grade)).length;
  el('dbCgpaNote').textContent = !hasStanding
    ? (EMPTY.cgpa || '')
    : graded + ' graded course' + (graded === 1 ? '' : 's') + ' counted';

  // "Your hard work is showing." only when the recorded numbers confirm a higher CGPA than the previous CGPA the student entered
  const trendEl = el('dbCgpaTrend');
  if (trendEl){
    const imp = hasStanding ? Voice.cgpaImprovement({ priorCgpa: state.priorCgpa, priorCredits: state.priorCredits, cgpa: st.cgpa, countedCredits: st.tableActiveCredits }) : null;
    trendEl.hidden = !imp;
    const kind = !window.gradacusPrefs || window.gradacusPrefs.get('recognition') !== 'off';   // with recognition off, only the plain fact remains
    trendEl.innerHTML = imp ? (kind ? `<b>${esc(imp.title)}</b> ` : '') + esc(imp.text) : '';
  }

  // degree progress: only meaningful once there is something to measure
  const progressFill = el('dbProgressFill');
  if (hasStanding){
    el('dbCredits').textContent = round1(st.earnedCredits) + ' / ' + required + ' credits';
    if (progressFill) progressFill.style.width = pct + '%';
    el('dbPct').textContent = pct + '%';
    el('dbProgram').textContent = (required === 136 ? 'CSE degree' : 'CS degree') + ' · from the records you\u2019ve entered';
  } else {
    el('dbCredits').textContent = '';
    if (progressFill) progressFill.style.width = '0%';
    el('dbPct').textContent = '--';
    el('dbProgram').textContent = EMPTY.progress || '';
  }

  // the roadmap block for the student's own current semester (never assumed from a sequence)
  const sems = (state.planner.semesters || []).slice().sort((x, y) => (x.number || 0) - (y.number || 0));
  const curBlock = semNow ? sems.find(x => x.number === semNow) || null : null;

  const ti = d => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  el('dbTiles').innerHTML = [
    [ti('<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5"/>'), hasStanding ? round1(st.earnedCredits) : '--', 'Completed credits'],
    [ti('<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14"/>'), hasStanding ? round1(Math.max(required - st.earnedCredits, 0)) : '--', 'Remaining credits'],
    [ti('<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>'), curBlock ? curBlock.codes.length : '--', 'Courses this semester'],
    [ti('<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>'), semNow ? semNow : '--', 'Current semester']
  ].map(t => `<div class="stat">${t[0]}<div class="val">${t[1]}</div><div class="label">${t[2]}</div></div>`).join('');

  // upcoming deadlines
  const open = D().items.filter(i => !i.completedAt);
  const next = open.slice().sort((a, b) => due(a) - due(b)).slice(0, 5);
  el('dbDeadlines').innerHTML = next.length ? next.map(it => {
    const c = course(it.courseId), d = due(it);
    return `<div class="db-row" style="--cc:${cColor(c)}">
      <div class="db-row-main"><div class="db-row-title">${esc(it.title)}</div>
      <div class="db-row-meta">${c ? esc(c.code) + ' · ' : ''}${esc(it.type || '')} · ${fmtDate(d)}, ${fmtTime(d)}</div></div>
      <div class="db-row-side">${cdHtml(it)}</div></div>`;
  }).join('') : `<div class="dl-empty">${esc(EMPTY.deadlines || '')}</div>`;

  // semester card: the student's current semester if they set one, otherwise the first planned block (as before)
  let focus = null, tag = '', hint = '';
  if (semNow){
    if (curBlock){ focus = curBlock; tag = 'Current'; }
    else { focus = sems.find(x => x.number > semNow && x.codes.length) || null; if (focus) tag = 'Next planned'; }
  } else {
    focus = sems.find(x => x.codes.length) || null;
    if (focus) tag = 'Planned';
    hint = `<div class="dl-empty">${esc(EMPTY.semester || '')} <button type="button" class="text-link" data-dash="profile">Complete Academic Profile</button></div>`;
  }
  if (!focus){
    el('dbSemester').innerHTML = semNow
      ? `<div class="dl-empty">${esc(EMPTY.semesterPlan || '')} <button type="button" class="text-link" data-goto="page-planner">Plan Semester</button></div>`
      : hint + `<div class="dl-empty">${esc(EMPTY.noSemester || '')}</div>`;
  } else {
    let total = 0, unknown = 0;
    const rows = focus.codes.map(code => {
      const info = getCourseInfo(code);
      const known = info && info.credits != null && isFinite(parseFloat(info.credits));
      if (known) total += parseFloat(info.credits); else unknown++;
      return `<div class="db-row"><div class="db-row-main"><div class="db-row-title">${esc(courseLabel(code))}</div>
        <div class="db-row-meta">${esc(info && info.name !== CUSTOM_NAME_PLACEHOLDER && info.name !== courseLabel(code) ? info.name : '')}</div></div><div class="db-row-side">${known ? parseFloat(info.credits) + ' cr' : '-- cr'}</div></div>`;
    }).join('');
    const creditsText = focus.codes.length ? (round1(total) + ' credits' + (unknown ? ' · ' + unknown + ' course' + (unknown === 1 ? '' : 's') + ' without credit information' : '')) : '';
    el('dbSemester').innerHTML = (hint || '') + `<div class="db-sem-head"><b>${esc(focus.label)}${tag ? ' <small class="db-tag">' + esc(tag) + '</small>' : ''}</b><span>${esc(creditsText)}</span></div>` +
      (rows || `<div class="dl-empty">${esc(EMPTY.semesterPlan || '')}</div>`);
  }

  // grade snapshot
  const counts = {};
  state.courses.forEach(c => { if (c.included && !c.replaced && gradeFromLetter(c.grade)) counts[c.grade] = (counts[c.grade] || 0) + 1; });
  const letters = GRADE_SCALE.map(g => g.letter).filter(l => counts[l]);
  const max = Math.max(1, ...letters.map(l => counts[l]));
  el('dbGrades').innerHTML = letters.length ? letters.map(l =>
    `<div class="db-bar"><span class="db-bar-l">${l}</span><div class="db-bar-t"><i style="width:${Math.round(counts[l] / max * 100)}%"></i></div><span class="db-bar-n">${counts[l]}</span></div>`
  ).join('') : `<div class="dl-empty">${esc(EMPTY.grades || '')}</div>`;

  // personal layer: greeting, one contextual message, context-aware quick actions, and "Your Progress, Your Pace"
  const facts = collectFacts();
  if (window.gradacusDashboard) window.gradacusDashboard.render(facts);
  if (window.gradacusProgress) window.gradacusProgress.render(facts);
  if (window.gradacusProfile) window.gradacusProfile.refresh();
}
document.body.dataset.page = 'page-dashboard';
document.querySelectorAll('.nav-tab').forEach(t => t.addEventListener('click', () => { document.body.dataset.page = t.dataset.page; if (t.dataset.page === 'page-dashboard'){ dbRender(); if (window.dashDial) window.dashDial.replay(); } }));

/* ---------- notifications (derived from real deadline data; no stored notification objects) ---------- */
// Overdue deadlines and deadlines due within the next 7 days, for items not yet completed.
window.dlNotifications = function(){
  if (!state || !state.deadlines || !stateLoaded) return [];
  const now = Date.now(), over = [], soon = [];
  const inAppDays = window.gradacusPrefs ? window.gradacusPrefs.get('inAppDays') : 7;   // 0 = no upcoming alerts (overdue ones stay listed)
  D().items.forEach(it => {
    if (it.completedAt) return;
    const t = +due(it); if (!isFinite(t)) return;
    (t < now ? over : t - now <= inAppDays * DAY ? soon : []).push({ it, t });
  });
  over.sort((a, b) => b.t - a.t);          // most recently missed first
  soon.sort((a, b) => a.t - b.t);          // soonest first
  const mk = (kind, { it, t }) => {
    const d = new Date(t), c = course(it.courseId), n = dayDiff(d);
    const name = it.title || 'Untitled deadline';
    const meta = `${name} · ${c ? c.code + ' · ' : ''}${it.type || 'Deadline'} · ${fmtDate(d)}, ${fmtTime(d)}`;
    if (kind === 'over')
      return { id: `${kind}:${it.id}:${t}`, kind, itemId: it.id, title: Voice.OVERDUE.title, status: `Passed ${cd(t - now).replace(/^Overdue by /, '')} ago`, meta, note: Voice.OVERDUE.text };
    return { id: `${kind}:${it.id}:${t}`, kind, itemId: it.id, title: Voice.approachingTitle(c && c.code, it.type),
      status: n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due in ${n} days`, meta };
  };
  return over.map(o => mk('over', o)).concat(soon.map(o => mk('soon', o)));
};
window.dlOpenDetails = id => { if (state && state.deadlines && find(id)) openDetails(id); };
window.dlOpenSettings = () => { if (state && state.deadlines){ ensure(); openSettings(); } };
window.dlCloseModal = () => closeModal();

window.dlEnsure = ensure; window.dbRender = dbRender; window.dlRender = function(){ render(); dbRender(); };
init();
})();


/* ======================================================================
   Top bar controls: notification bell + account menu
   ====================================================================== */
(function(){
  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const nBtn = $('notifBtn'), nPanel = $('notifPanel'), nBadge = $('notifBadge');
  const uBtn = $('userMenuBtn'), uMenu = $('userMenu');
  if (!nBtn || !uBtn) return;

  /* ---------- shared popover behaviour ---------- */
  const pops = [ { btn: nBtn, pop: nPanel, build: buildNotifs }, { btn: uBtn, pop: uMenu, build: buildMenu } ];
  const isOpen = p => !p.pop.hidden;
  function close(p, refocus){
    if (!isOpen(p)) return;
    p.pop.hidden = true; p.btn.setAttribute('aria-expanded', 'false');
    if (refocus) p.btn.focus();
  }
  function closeAll(refocus){ pops.forEach(p => close(p, refocus && isOpen(p))); }
  function open(p, focusFirst){
    pops.forEach(o => { if (o !== p) close(o); });
    p.build();
    p.pop.hidden = false; p.btn.setAttribute('aria-expanded', 'true');
    if (focusFirst){ const f = focusables(p.pop)[0]; if (f) f.focus(); }
  }
  const focusables = root => Array.from(root.querySelectorAll('button:not([disabled]), a[href]'));
  pops.forEach(p => {
    p.btn.addEventListener('click', () => isOpen(p) ? close(p) : open(p, p === pops[1]));
    p.btn.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' && !isOpen(p)){ e.preventDefault(); open(p, true); }
    });
    p.pop.addEventListener('keydown', e => {
      const items = focusables(p.pop), i = items.indexOf(document.activeElement);
      if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(p, true); }
      else if (e.key === 'Tab'){ close(p); }
      else if (e.key === 'ArrowDown'){ e.preventDefault(); (items[(i + 1) % items.length] || {focus(){}}).focus(); }
      else if (e.key === 'ArrowUp'){ e.preventDefault(); (items[(i - 1 + items.length) % items.length] || {focus(){}}).focus(); }
      else if (e.key === 'Home'){ e.preventDefault(); if (items[0]) items[0].focus(); }
      else if (e.key === 'End'){ e.preventDefault(); if (items.length) items[items.length - 1].focus(); }
    });
  });
  document.addEventListener('mousedown', e => { if (!e.target.closest('.tb-wrap')) closeAll(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(true); });
  window.addEventListener('blur', () => closeAll());

  /* ---------- account menu ---------- */
  const ICON = {
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/>',
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4-6 8-6s7 1.5 8 6"/>',
    out: '<path d="M9 4H5a1 1 0 00-1 1v14a1 1 0 001 1h4"/><path d="M16 8l4 4-4 4M20 12H9"/>',
    in: '<path d="M15 4h4a1 1 0 011 1v14a1 1 0 01-1 1h-4"/><path d="M8 8l-4 4 4 4M4 12h11"/>',
    plus: '<circle cx="12" cy="8" r="3.5"/><path d="M4 20c.8-4 3.6-5.5 8-5.5M18 14v6M15 17h6"/>'
  };
  const mi = (act, icon, label) => `<button type="button" class="tb-item" role="menuitem" data-act="${act}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[icon]}</svg><span>${label}</span></button>`;
  const syncText = () => { const el = $('syncStatus'); return el ? el.textContent.trim() : ''; };
  const syncCls = () => { const el = $('syncStatus'); return el ? (['saved','saving','error'].find(c => el.classList.contains(c)) || '') : ''; };
  function buildMenu(){
    const guest = isGuest || !currentUser;
    const sync = syncText();
    const pn = window.gradacusProfile ? window.gradacusProfile.menuName() : '';
    uMenu.innerHTML = guest
      ? `<div class="tb-head"><div class="tb-name">${esc(pn || 'Guest')}</div><div class="tb-sub">Guest account</div><div class="tb-sub">Data stays on this device</div>${sync ? `<div class="tb-sync ${syncCls()}">${esc(sync)}</div>` : ''}</div>
         <div class="tb-list">${mi('profile', 'user', 'My profile')}${mi('settings', 'gear', 'Settings')}${mi('login', 'in', 'Log In')}${mi('signup', 'plus', 'Create Account')}</div>`
      : `<div class="tb-head"><div class="tb-name" title="${esc(pn || currentUser.email)}">${esc(pn || currentUser.email)}</div><div class="tb-sub">${esc(pn ? currentUser.email : 'Signed-in account')}</div>${sync ? `<div class="tb-sync ${syncCls()}">${esc(sync)}</div>` : ''}</div>
         <div class="tb-list">${mi('profile', 'user', 'My profile')}${mi('settings', 'gear', 'Settings')}${mi('welcome', 'home', 'Return to Welcome Page')}${mi('signout', 'out', 'Sign Out')}</div>`;
  }
  uMenu.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    close(pops[1]);
    switch (b.dataset.act){
      case 'profile': if (window.GradacusFocus) window.GradacusFocus.returnTo(uBtn); else uBtn.focus(); if (window.gradacusProfile) window.gradacusProfile.openProfile(); break;
      case 'settings': if (window.GradacusFocus) window.GradacusFocus.returnTo(uBtn); if (window.dlOpenSettings) window.dlOpenSettings(); break;
      case 'welcome': showWelcomePage(); break;
      case 'signout': signOutUser(); break;
      case 'login': leaveGuestForAuth('login'); break;
      case 'signup': leaveGuestForAuth('signup'); break;
    }
  });

  // the sidebar's Settings entry opens the same Settings dialog as the account menu
  const sideSet = $('sideSettingsBtn');
  if (sideSet) sideSet.addEventListener('click', () => { if (window.dlOpenSettings) window.dlOpenSettings(); });   // the sidebar button is itself the opener

  /* ---------- notifications ---------- */
  const readKey = () => 'gradacus-notif-read:' + (isGuest ? 'guest' : (currentUser && currentUser.uid) || 'anon');
  function getRead(){ try { return new Set(JSON.parse(localStorage.getItem(readKey()) || '[]')); } catch (e) { return new Set(); } }
  function setRead(set){ try { localStorage.setItem(readKey(), JSON.stringify(Array.from(set).slice(-400))); } catch (e) {} }
  const list = () => (window.dlNotifications ? window.dlNotifications() : []);
  function refreshBadge(){
    const read = getRead(), n = list().filter(x => !read.has(x.id)).length;
    nBadge.hidden = n === 0; nBadge.textContent = n > 9 ? '9+' : String(n);
    nBtn.setAttribute('aria-label', n ? `Notifications, ${n} unread` : 'Notifications');
  }
  function buildNotifs(){
    const all = list(), read = getRead(), unread = all.filter(x => !read.has(x.id)).length, MAX = 12;
    const rows = all.slice(0, MAX).map(x => `<li><button type="button" class="nt-item ${read.has(x.id) ? 'read' : 'unread'} ${x.kind}" data-nid="${esc(x.id)}" data-item="${esc(x.itemId)}">
        <span class="nt-dot" aria-hidden="true"></span>
        <span class="nt-body"><span class="nt-title">${esc(x.title)}</span><span class="nt-status">${esc(x.status)}</span><span class="nt-meta">${esc(x.meta)}</span>${x.note ? `<span class="nt-meta">${esc(x.note)}</span>` : ''}</span>
        <span class="sr-only">${read.has(x.id) ? 'Read' : 'Unread'}</span></button></li>`).join('');
    nPanel.innerHTML = `<div class="tb-phead"><h3>Notifications</h3>${unread ? '<button type="button" class="nt-markall">Mark all as read</button>' : ''}</div>`
      + (all.length
        ? `<ul class="nt-list">${rows}</ul>${all.length > MAX ? `<div class="nt-more">+${all.length - MAX} more in the Deadline Tracker</div>` : ''}<div class="tb-pfoot"><button type="button" class="nt-open">Open Deadline Tracker →</button></div>`
        : `<div class="nt-empty">${esc(Voice.EMPTY.notifications)}</div>`);
  }
  nPanel.addEventListener('click', e => {
    if (e.target.closest('.nt-markall')){
      const read = getRead(); list().forEach(x => read.add(x.id)); setRead(read); buildNotifs(); refreshBadge();
      const f = nPanel.querySelector('button'); if (f) f.focus();
      return;
    }
    if (e.target.closest('.nt-open')){ close(pops[0]); gotoPage('page-deadlines'); return; }
    const it = e.target.closest('.nt-item'); if (!it) return;
    const read = getRead(); read.add(it.dataset.nid); setRead(read); refreshBadge();
    close(pops[0]);
    gotoPage('page-deadlines');
    setTimeout(() => { if (window.GradacusFocus) window.GradacusFocus.returnTo(nBtn); if (window.dlOpenDetails) window.dlOpenDetails(it.dataset.item); }, 120);
  });

  window.tbRefresh = function(){ refreshBadge(); if (!nPanel.hidden) buildNotifs(); };
  setInterval(window.tbRefresh, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) window.tbRefresh(); });
  const _dl = window.dlRender; window.dlRender = function(){ _dl(); window.tbRefresh(); };
  window.tbRefresh();
})();

// CGPA page: shortcuts from Course History to the sections below it.
document.querySelectorAll('[data-jump]').forEach(btn => btn.addEventListener('click', () => {
  const target = document.getElementById(btn.dataset.jump);
  if (!target) return;
  if (target.tagName === 'DETAILS') target.open = true;
  target.scrollIntoView({ block: 'start' });
  if (target.tagName === 'INPUT') target.focus({ preventScroll: true });
}));
