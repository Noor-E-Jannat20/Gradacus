/* ======================================================================
   Gradacus: scenario tools, HTML builders (Cycle 12).

   Turns the results of scenario-core.js into HTML strings. No DOM access, no storage, no calculation. Every figure
   shown was already worked out in the core, and every dynamic string is escaped.

   Hypothetical results always carry the word "Hypothetical" and a dashed outline, and recorded figures always carry the word
   "Recorded", so the difference never rests on colour.
   ====================================================================== */
(function (root) {
  'use strict';

  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f2 = n => n.toFixed(2);
  const f1 = n => String(Math.round(n * 10) / 10);
  const isNum = n => typeof n === 'number' && Number.isFinite(n);
  const dash = '<span class="ins-na" aria-label="not available">\u2014</span>';
  const cell = (label, html, cls) => '<td data-label="' + esc(label) + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + html + '</td>';
  const opt = (value, text, sel, extra) => '<option value="' + esc(value) + '"' + (sel ? ' selected' : '') + (extra || '') + '>' + esc(text) + '</option>';

  const GRADE_KINDS = [
    ['grade', 'A different grade for one of my courses'],
    ['credits', 'Different credits for one of my courses'],
    ['repeat', 'Repeating a course I have taken'],
    ['proposed', 'A course I might take (proposed)']
  ];
  const PLAN_KINDS = [
    ['leave-out', 'Leave a course out of a semester'],
    ['move', 'Move (postpone) a planned course'],
    ['add', 'Add a course to a semester']
  ];
  const STATE_WORDS = { done: 'Completed', 'in-progress': 'In progress', planned: 'Planned', 'not-planned': 'Not placed in any semester', 'past-unrecorded': 'In an earlier semester, no passing grade recorded' };

  /* ---------- shared ---------- */

  function chip(text) { return '<span class="sc-chip">' + esc(text) + '</span>'; }

  function guidanceHtml(actions, heading) {
    if (!actions.length) {
      return '<div class="sc-guide sc-guide-empty"><h3>' + esc(heading) + '</h3><p class="ins-muted">Nothing in your records points to something specific here right now. You can still try any scenario below.</p></div>';
    }
    return '<div class="sc-guide"><h3>' + esc(heading) + '</h3><ul class="sc-guide-list">' + actions.map(a =>
      '<li><div class="sc-guide-text"><b>' + esc(a.title) + '</b><span>' + esc(a.evidence) + '</span></div>' +
      '<button type="button" class="btn small ghost" data-sc-act="' + esc(a.id) + '">' + esc(actionLabel(a)) + '</button></li>').join('') + '</ul></div>';
  }
  function actionLabel(a) {
    if (a.tool === 'goto') return 'Go to it';
    if (a.tool === 'grades') return 'Try grades';
    if (a.tool === 'prereq') return 'Look at prerequisites';
    return a.preset && a.preset.type === 'add' ? 'Try adding a course' : a.preset && a.preset.type === 'leave-out' ? 'Try leaving one out' : 'Try a change';
  }

  function explainHtml(x, opts) {
    const o = opts || {};
    const block = (title, items) => items && items.length ? '<div class="sc-ex-block"><h4>' + esc(title) + '</h4><ul>' + items.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul></div>' : '';
    const rule = (x.rule || []).slice();
    if (x.formula) { rule.push('Recorded: ' + x.formula.recorded); rule.push('In this scenario: ' + x.formula.scenario); }
    return '<details class="sc-explain" open><summary>How this was worked out <span class="sc-chip">' + esc(x.label) + '</span></summary>' +
      block('Records used', x.recordsUsed) + block('Assumptions', x.assumptions) + block('Rule applied', rule) +
      block(o.missingTitle || 'What is missing or left out', x.missing && x.missing.length ? x.missing : ['Nothing is missing for this calculation.']) + '</details>';
  }

  function stepsHtml(items, removeLabel) {
    if (!items.length) return '';
    return '<ol class="sc-steps" aria-label="Steps in this scenario">' + items.map((s, i) =>
      '<li class="' + (s.problem ? 'sc-step-bad' : '') + '"><span class="sc-step-text">' + esc(s.text) + (s.problem ? '<small class="sc-step-note"><b>Not applied:</b> ' + esc(s.problem) + '</small>' : '') + '</span>' +
      '<button type="button" class="btn small ghost" data-sc-remove="' + i + '" aria-label="' + esc(removeLabel + ': ' + s.text) + '">Remove</button></li>').join('') + '</ol>';
  }

  /* ---------- grade scenarios ---------- */

  // o: { grades:[letters], courses:{grade:[{id,label,note}], credits:[...], repeat:[...]} }
  function gradeFormHtml(f, o) {
    const kind = f.kind || 'grade';
    const courses = (o.courses[kind] || []);
    const gradeSel = '<div class="field"><label for="scGrade">' + (kind === 'repeat' ? 'Grade you would get when repeating' : 'Grade to try') + '</label><select id="scGrade" data-sc-field="grade">' +
      opt('', 'Choose a grade', !f.grade, ' disabled') + o.grades.map(g => opt(g, g, f.grade === g)).join('') + '</select></div>';
    const courseSel = '<div class="field"><label for="scCourse">Course</label><select id="scCourse" data-sc-field="courseId">' +
      (courses.length ? courses.map(c => opt(c.id, c.label, String(f.courseId) === String(c.id))).join('') : opt('', 'No suitable course in your history', true, ' disabled')) + '</select></div>';
    const credits = '<div class="field"><label for="scCredits">Credits</label><input id="scCredits" type="number" inputmode="decimal" min="0.5" max="30" step="0.5" data-sc-field="credits" value="' + esc(f.credits) + '"></div>';
    const code = '<div class="field"><label for="scCode">Course code <small>(optional)</small></label><input id="scCode" type="text" maxlength="24" autocomplete="off" data-sc-field="code" value="' + esc(f.code) + '" placeholder="e.g. CSE422"></div>';
    let fields;
    if (kind === 'grade' || kind === 'repeat') fields = courseSel + gradeSel;
    else if (kind === 'credits') fields = courseSel + credits;
    else fields = code + credits + gradeSel;
    const hint = {
      grade: 'Works for a graded course, and for one with no grade yet.',
      credits: 'See how a different credit value changes the weight of a course you have taken.',
      repeat: 'The repeat replaces the earlier attempt in the calculation, even if it is lower. This is the rule Gradacus already uses for retakes.',
      proposed: 'Add each course you are considering. Together they form a proposed semester.'
    }[kind];
    return '<div class="sc-form"><div class="field"><label for="scKind">What would you like to try?</label><select id="scKind" data-sc-field="kind">' +
      GRADE_KINDS.map(k => opt(k[0], k[1], k[0] === kind)).join('') + '</select></div>' + fields +
      '<p class="sc-hint">' + esc(hint) + '</p>' +
      (f.error ? '<p class="sc-error" role="alert">' + esc(f.error) + '</p>' : '') +
      '<button type="button" class="btn full" id="scAddBtn" data-sc-add="grade"' + (kind !== 'proposed' && !courses.length ? ' disabled' : '') + '>Add to scenario</button></div>';
  }

  function figureRow(label, rec, scen, digits, unit, deltaWord) {
    const fmt = v => (v === null ? dash : (digits === 2 ? f2(v) : f1(v)) + (unit ? ' <small>' + esc(unit) + '</small>' : ''));
    let diff = dash;
    if (isNum(rec) && isNum(scen)) {
      const d = digits === 2 ? Math.round((Number(scen.toFixed(2)) - Number(rec.toFixed(2))) * 100) / 100 : Math.round((scen - rec) * 10) / 10;
      diff = d === 0 ? '<span aria-hidden="true">=</span> the same' : '<span aria-hidden="true">' + (d > 0 ? '\u25b2' : '\u25bc') + '</span> ' + (d > 0 ? 'higher' : 'lower') + ' by ' + (digits === 2 ? f2(Math.abs(d)) : f1(Math.abs(d)));
    }
    return '<tr><th scope="row" data-label="Measure">' + esc(label) + '</th>' + cell('Recorded', fmt(rec)) + cell('In this scenario (hypothetical)', fmt(scen)) + cell('Difference', diff) + '</tr>';
  }

  function gradeResultHtml(r, recordedCgpa) {
    if (!r.active) {
      return '<div class="sc-result sc-result-idle" aria-live="polite"><p class="ins-muted">' +
        (isNum(recordedCgpa) ? 'Recorded CGPA: <b>' + f2(recordedCgpa) + '</b>. Add something above to see how a scenario would compare. ' : 'You have no graded courses yet, so there is no recorded CGPA. You can still try a proposed course. ') +
        'Nothing here changes your records.</p></div>';
    }
    const a = r.actual, h = r.hypothetical;
    const proposed = r.proposed ? '<p class="sc-proposed"><b>Proposed semester</b> (' + esc(r.proposed.count) + (r.proposed.count === 1 ? ' course' : ' courses') + ', ' + f1(r.proposed.credits) + ' credits): GPA <b>' + (isNum(r.proposed.gpa) ? f2(r.proposed.gpa) : '\u2014') + '</b> on its own.</p>' : '';
    const headline = isNum(h.cgpa)
      ? 'CGPA in this scenario: <b>' + f2(h.cgpa) + '</b>' + (r.word ? ' <span class="sc-delta"><span aria-hidden="true">' + (r.delta > 0 ? '\u25b2' : r.delta < 0 ? '\u25bc' : '=') + '</span> ' + (r.word === 'the same' ? 'the same as' : r.word + ' by ' + f2(Math.abs(r.delta)) + ' than') + ' your recorded ' + f2(a.cgpa) + '</span>' : '')
      : 'No CGPA can be worked out in this scenario: there are no credits to calculate with.';
    return '<div class="sc-result" aria-live="polite"><div class="sc-result-head">' + chip('Hypothetical') + '<span>Not saved. Not your record.</span></div>' +
      '<p class="sc-headline">' + headline + '</p>' + proposed +
      '<div class="ins-scroll"><table class="ins-table ins-stack"><caption class="sr-only">Recorded figures compared with the hypothetical scenario</caption><thead><tr><th scope="col">Measure</th><th scope="col">Recorded</th><th scope="col">In this scenario (hypothetical)</th><th scope="col">Difference</th></tr></thead><tbody>' +
      figureRow('CGPA', a.cgpa, h.cgpa, 2) + figureRow('Credits attempted', a.attempted, h.attempted, 1, 'credits') + figureRow('Credits earned', a.earned, h.earned, 1, 'credits') + '</tbody></table></div>' +
      '<p class="sc-caution">This shows what the numbers would be if these grades were earned. It does not say they will be.</p>' +
      explainHtml(r.explanation) + '</div>';
  }

  /* ---------- plan scenarios ---------- */

  // o: { planned:[{id,label,sem}], candidates:[{code,name,credits,group}], semesters:[{id,number,label,credits,count,full}] }
  function planFormHtml(f, o) {
    const type = f.type || 'leave-out';
    let courseField;
    if (type === 'add') {
      const groups = {};
      o.candidates.forEach(c => { (groups[c.group] = groups[c.group] || []).push(c); });
      const names = { foundation: 'Foundation', core: 'Core', elective: 'Elective' };
      courseField = '<div class="field"><label for="spCourse">Course to add</label><select id="spCourse" data-sp-field="id">' +
        (o.candidates.length ? Object.keys(groups).map(g => '<optgroup label="' + esc(names[g] || g) + '">' + groups[g].map(c => opt(c.code, c.code + ' \u00b7 ' + c.name + ' (' + f1(c.credits) + ' cr)', f.id === c.code)).join('') + '</optgroup>').join('') : opt('', 'Every curriculum course is completed or planned', true, ' disabled')) + '</select></div>';
    } else {
      courseField = '<div class="field"><label for="spCourse">Planned course</label><select id="spCourse" data-sp-field="id">' +
        (o.planned.length ? o.planned.map(c => opt(c.id, c.label, f.id === c.id)).join('') : opt('', 'No planned course to change', true, ' disabled')) + '</select></div>';
    }
    const semField = type === 'leave-out' ? '' :
      '<div class="field"><label for="spSem">' + (type === 'move' ? 'Move it to' : 'Add it to') + '</label><select id="spSem" data-sp-field="semId">' +
      (o.semesters.length ? o.semesters.map(s => opt(s.id, s.label + ' \u00b7 ' + f1(s.credits) + ' credits' + (s.full ? ' (full)' : ''), f.semId === s.id)).join('') : opt('', 'No later semester in the roadmap yet', true, ' disabled')) + '</select></div>';
    const usable = type === 'add' ? o.candidates.length > 0 : o.planned.length > 0;
    const hint = {
      'leave-out': 'See what leaving a course out of its semester means for your credits, for example to take fewer credits in a semester.',
      move: 'Postponing is allowed only where the roadmap\u2019s prerequisite check allows it.',
      add: 'A course whose prerequisite is not completed or planned can still be tried; it will be flagged.'
    }[type];
    return '<div class="sc-form"><div class="field"><label for="spType">What would you like to try?</label><select id="spType" data-sp-field="type">' + PLAN_KINDS.map(k => opt(k[0], k[1], k[0] === type)).join('') + '</select></div>' +
      courseField + semField + '<p class="sc-hint">' + esc(hint) + '</p>' +
      (f.error ? '<p class="sc-error" role="alert">' + esc(f.error) + '</p>' : '') +
      '<button type="button" class="btn full" id="spAddBtn" data-sc-add="plan"' + (usable ? '' : ' disabled') + '>Add to scenario</button></div>';
  }

  function planResultHtml(r, helpers) {
    const text = i => (helpers && helpers.issueText ? helpers.issueText(i) : '');
    if (!r.active) {
      return '<div class="sc-result sc-result-idle" aria-live="polite"><p class="ins-muted">Add a change above to compare it with your saved roadmap. Nothing here changes your roadmap.</p></div>';
    }
    const rows = r.rows.map(x => '<tr><th scope="row" data-label="Measure">' + esc(x.label) + '</th>' + cell('Saved roadmap', f1(x.base) + ' <small>credits</small>') + cell('In this scenario (hypothetical)', f1(x.scenario) + ' <small>credits</small>') +
      cell('Difference', x.delta === 0 ? '<span aria-hidden="true">=</span> the same' : '<span aria-hidden="true">' + (x.delta > 0 ? '\u25b2' : '\u25bc') + '</span> ' + (x.delta > 0 ? 'higher' : 'lower') + ' by ' + f1(Math.abs(x.delta)))).join('');
    const changed = r.loads.filter(l => l.changed);
    const loads = changed.length ? '<h4 class="ins-sub">Semesters that change</h4><div class="ins-scroll"><table class="ins-table ins-stack"><caption class="sr-only">Credits and courses per semester, saved roadmap against scenario</caption><thead><tr><th scope="col">Semester</th><th scope="col">Saved roadmap</th><th scope="col">In this scenario (hypothetical)</th></tr></thead><tbody>' +
      changed.map(l => '<tr><th scope="row" data-label="Semester">Semester ' + l.number + (l.status === 'current' ? ' <small class="ins-flag">current</small>' : '') + '</th>' + cell('Saved roadmap', f1(l.baseCredits) + ' credits, ' + l.baseCount + (l.baseCount === 1 ? ' course' : ' courses')) + cell('In this scenario (hypothetical)', f1(l.scenarioCredits) + ' credits, ' + l.scenarioCount + (l.scenarioCount === 1 ? ' course' : ' courses'))).join('') + '</tbody></table></div>' : '';
    const flags = (title, list, cls) => list.length ? '<div class="sc-flags ' + cls + '"><h4 class="ins-sub">' + esc(title) + '</h4><ul>' + list.map(i => '<li>' + esc(text(i)) + '</li>').join('') + '</ul></div>' : '';
    return '<div class="sc-result" aria-live="polite"><div class="sc-result-head">' + chip('Hypothetical') + '<span>Not saved. Your roadmap is unchanged.</span></div>' +
      '<h4 class="ins-sub">What this scenario changes</h4><ul class="sc-changes">' + r.changes.map(c => '<li>' + esc(c.text) + '</li>').join('') + '</ul>' +
      '<div class="ins-scroll"><table class="ins-table ins-stack"><caption class="sr-only">Saved roadmap compared with the hypothetical scenario</caption><thead><tr><th scope="col">Measure</th><th scope="col">Saved roadmap</th><th scope="col">In this scenario (hypothetical)</th><th scope="col">Difference</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="sc-grad"><b>Saved roadmap:</b> ' + esc(r.graduation.base) + '<br><b>This scenario:</b> ' + esc(r.graduation.scenario) + '</p>' + loads +
      flags('Newly flagged in this scenario', r.newIssues, 'sc-flags-new') + flags('No longer flagged in this scenario', r.resolvedIssues, 'sc-flags-gone') +
      '<p class="sc-caution">These are calculations from your saved records and the curriculum data. They do not register you for anything, and they do not mean a course will be available in a semester.</p>' +
      explainHtml(r.explanation) + '</div>';
  }

  /* ---------- prerequisites ---------- */

  function prereqFormHtml(codes, selected) {
    return '<div class="sc-form sc-form-inline"><div class="field"><label for="scPre">Course</label><select id="scPre" data-sc-pre>' + opt('', 'Choose a course', !selected, ' disabled') +
      codes.map(c => opt(c.code, c.code + ' \u00b7 ' + c.name, c.code === selected)).join('') + '</select></div></div>';
  }

  function prereqResultHtml(r) {
    if (!r) return '<div class="sc-result sc-result-idle"><p class="ins-muted">Choose a course to see which prerequisites it needs, in what order, and how soon the chain could be finished.</p></div>';
    if (!r.ok) return '<div class="sc-result"><p class="sc-error" role="alert">' + esc(r.message) + '</p></div>';
    const where = n => (n.semester ? ' \u00b7 Semester ' + n.semester : '');
    const head = '<p class="sc-headline"><b>' + esc(r.course.code) + '</b> ' + esc(r.course.name) + ' <small>(' + f1(r.course.credits) + ' credits)</small></p>';
    if (r.state === 'done') {
      return '<div class="sc-result"><div class="sc-result-head">' + chip('From the curriculum data') + '<span>Looked up, not saved.</span></div>' + head + '<p>You already have a passing grade for this course, so it needs nothing further.</p>' + explainHtml(r.explanation, { missingTitle: 'What is missing' }) + '</div>';
    }
    const tree = r.nodes.map(n => '<li class="sc-node sc-node-' + esc(n.state) + '" style="--d:' + n.depth + '"><span class="sc-node-code">' + esc(n.code) + '</span> ' + esc(n.name) +
      ' <small class="ins-flag">' + esc(STATE_WORDS[n.state] || n.state) + esc(where(n)) + '</small>' +
      (n.listed.length ? '' : (n.known ? ' <small class="ins-muted">no prerequisites listed</small>' : ' <small class="ins-muted">prerequisites not entered</small>')) + '</li>').join('');
    const order = r.order.length ? '<h4 class="ins-sub">Still to do, in this order</h4><ol class="sc-order">' + r.order.map(n => '<li><b>' + esc(n.code) + '</b> ' + esc(n.name) + ' <small>(' + esc(STATE_WORDS[n.state]) + esc(where(n)) + ')</small></li>').join('') + '</ol>'
      : '<p>Every prerequisite is already completed.</p>';
    const earliest = r.earliestSemester ? '<p><b>Earliest semester:</b> Semester ' + r.earliestSemester + ', if the prerequisites are taken one semester after another. This is a lower bound, not a promise: it assumes every course is offered every semester.</p>' : '';
    return '<div class="sc-result"><div class="sc-result-head">' + chip('From the curriculum data') + '<span>Looked up, not saved.</span></div>' + head +
      '<h4 class="ins-sub">What it needs</h4><ul class="sc-tree">' + tree + '</ul>' + order + earliest +
      (r.notes.length ? '<ul class="ins-caveats">' + r.notes.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') +
      explainHtml(r.explanation, { missingTitle: 'What is missing' }) + '</div>';
  }

  root.GradacusScenarioView = {
    esc, GRADE_KINDS, PLAN_KINDS, guidanceHtml, actionLabel, explainHtml, stepsHtml, gradeFormHtml, gradeResultHtml,
    planFormHtml, planResultHtml, prereqFormHtml, prereqResultHtml
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GradacusScenarioView;
})(typeof globalThis !== 'undefined' ? globalThis : this);
