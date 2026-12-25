/* ======================================================================
   Gradacus: academic planning, presentation (Cycle 10).

   Builds HTML strings from the model that plan-core.js produces. No DOM access, no storage, no state: it can be
   tested as plain strings (src/plan-view.test.js). app.js decides when to render and wires the events.
   Every figure shown here comes from the model; nothing is computed or assumed in this file.
   ====================================================================== */
(function (root) {
  'use strict';

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n1 = x => { const v = Math.round((parseFloat(x) || 0) * 10) / 10; return String(v); };
  const plural = (n, one, many) => n === 1 ? one : (many || one + 's');

  /* ---------- wording for plan issues (shared by the overview and the semester detail) ---------- */
  function issueText(i) {
    switch (i.type) {
      case 'prereq-order': return `${i.code} is planned in Semester ${i.semester}, but its prerequisite ${i.prereq} is planned in Semester ${i.prereqSemester}. Move one of them.`;
      case 'prereq-unverified': return `${i.code}: its prerequisite ${i.prereq} is not in your Course History or your plan. This is fine if you completed it earlier.`;
      case 'already-completed': return `${i.code} is planned, but it already has a passing grade in your Course History.`;
      case 'past-unrecorded': return `${i.code} is in Semester ${i.semester}, an earlier semester, but has no passing grade in your Course History.`;
      case 'heavy-load': return `Semester ${i.semester} has ${n1(i.credits)} credits, more than an even pace of ${n1(i.pace)} credits.`;
      case 'empty-gap': return `Semester ${i.semester} has no courses, but a later semester does.`;
      case 'custom-incomplete': return `A custom course in Semester ${i.semester} needs a code, a name and its credits.`;
      case 'unknown-course': return `${i.code} in Semester ${i.semester} is not in the curriculum data and is not a custom course.`;
      default: return '';
    }
  }

  const SEV_LABEL = { error: 'Fix', warn: 'Check', info: 'Note' };

  function issuesListHtml(issues, o) {
    o = o || {};
    const list = (o.limit ? issues.slice(0, o.limit) : issues);
    if (!list.length) return '';
    return `<ul class="pl-issues">${list.map(i => `<li class="pl-issue ${esc(i.severity)}"><span class="pl-sev">${SEV_LABEL[i.severity]}</span><span class="pl-issue-text">${esc(issueText(i))}</span>${
      o.links && i.semId ? `<button type="button" class="text-link" data-pl-sem="${esc(i.semId)}">Semester ${i.semester} →</button>` : ''}</li>`).join('')}</ul>`;
  }

  /* ---------- credit bar ---------- */
  function barHtml(m) {
    const c = m.credits;
    const total = Math.max(c.required, c.projected, 1);
    const seg = (cls, v, name) => v > 0 ? `<span class="pl-seg ${cls}" style="width:${(v / total * 100).toFixed(2)}%" title="${esc(name)}: ${n1(v)}"></span>` : '';
    const aria = `Of ${n1(c.required)} required credits: ${n1(c.completed)} completed, ${n1(c.inProgress)} in progress, ${n1(c.planned)} planned, ${n1(c.unplanned)} not yet planned.`;
    return `<div class="pl-bar" role="img" aria-label="${esc(aria)}">${seg('done', c.completed, 'Completed')}${seg('now', c.inProgress, 'In progress')}${seg('plan', c.planned, 'Planned')}${seg('open', c.unplanned, 'Not yet planned')}</div>
      <ul class="pl-legend">
        <li><i class="pl-sw done"></i><span>Completed</span><b>${n1(c.completed)}</b></li>
        <li><i class="pl-sw now"></i><span>In progress</span><b>${n1(c.inProgress)}</b></li>
        <li><i class="pl-sw plan"></i><span>Planned</span><b>${n1(c.planned)}</b></li>
        <li><i class="pl-sw open"></i><span>Not yet planned</span><b>${n1(c.unplanned)}</b></li>
      </ul>`;
  }

  function graduationHtml(m) {
    const g = m.graduation, c = m.credits;
    let t;
    switch (g.state) {
      case 'complete': t = `You have ${n1(c.completed)} credits, which meets the ${n1(c.required)} required.`; break;
      case 'no-plan': t = `${n1(g.remaining)} credits remain. Nothing is planned yet, so no projection can be made.`; break;
      case 'covered': t = `If you follow this plan, you would reach ${n1(g.projected)} of ${n1(c.required)} credits by Semester ${g.lastSemester}.`; break;
      case 'short': t = `Your plan reaches ${n1(g.projected)} of ${n1(c.required)} credits${g.lastSemester ? ` by Semester ${g.lastSemester}` : ''}. ${n1(g.unplanned)} credits are not planned yet.`; break;
      default: t = '';
    }
    return t ? `<p class="pl-grad"><b>Projected:</b> ${esc(t)}</p>` : '';
  }

  /* ---------- requirements (inside <details>) ---------- */
  const STATE_LABEL = { 'completed': 'Completed', 'in-progress': 'In progress', 'planned': 'Planned', 'not-planned': 'Not recorded or planned', 'past-unrecorded': 'Earlier semester, no grade' };
  function requirementsHtml(m) {
    const r = m.requirements, cp = r.compulsory, ot = r.other;
    const order = ['not-planned', 'past-unrecorded', 'planned', 'in-progress', 'completed'];
    const group = st => {
      const items = cp.items.filter(i => i.state === st);
      if (!items.length) return '';
      return `<div class="pl-req-group"><h4>${esc(STATE_LABEL[st])} <span>${items.length}</span></h4><ul>${items.map(i =>
        `<li><b>${esc(i.code)}</b><span>${esc(i.name)}</span><em>${n1(i.credits)} cr${i.semester && st !== 'completed' ? ` · Sem ${i.semester}` : ''}</em></li>`).join('')}</ul></div>`;
    };
    return `<div class="pl-req-body">
      <p class="pl-req-lead"><b>Compulsory courses</b> (foundation and core): ${cp.count} courses, ${n1(cp.total)} credits.</p>
      ${r.priorUnmatched ? `<p class="hint">${n1(r.priorCredits)} previously completed credits are not tied to specific courses, so some courses listed as <i>not recorded or planned</i> may already be done.</p>` : ''}
      ${order.map(group).join('')}
      ${r.impliedPrereqs.length ? `<p class="pl-req-lead"><b>Also needed as prerequisites</b></p>
        <p class="hint">These are not on the compulsory list, but a compulsory course lists them as a prerequisite.</p>
        <ul class="pl-implied">${r.impliedPrereqs.map(i => `<li><b>${esc(i.code)}</b><span>${esc(i.name)} · needed for ${esc(i.neededFor)}</span><em>${esc(STATE_LABEL[i.state])}${i.semester && i.state !== 'completed' ? ` · Sem ${i.semester}` : ''}</em></li>`).join('')}</ul>` : ''}
      <p class="pl-req-lead"><b>Elective and other credits</b></p>
      <p>The degree needs ${n1(ot.required)} credits beyond the compulsory list. Recorded so far: ${n1(ot.recorded)}. Planned: ${n1(ot.planned)}. Still to find: ${n1(ot.stillNeeded)}.</p>
      <p class="hint">${n1(ot.required)} is the program total minus the compulsory credits. The curriculum data does not say how elective credits must be chosen, so check your degree plan. ${ot.electiveOptions} elective courses are listed.</p>
    </div>`;
  }

  /* ---------- the four questions ---------- */
  function overviewHtml(m, o) {
    o = o || {};
    const c = m.credits, cp = m.requirements.compulsory;
    const cur = m.currentSemester;
    const curSem = m.semesters.find(s => s.number === cur);

    const completedCard = `<section class="pl-q" aria-labelledby="plQ1"><h3 id="plQ1">What have I completed?</h3>
      <p class="pl-big">${n1(c.completed)} <span>credits</span></p>
      <p class="pl-detail">${o.gradedCount ? `${o.gradedCount} graded ${plural(o.gradedCount, 'course')} in your Course History.` : 'No graded courses in your Course History yet.'}${o.priorCredits > 0 ? ` Includes ${n1(o.priorCredits)} previously completed credits.` : ''}</p>
      <button type="button" class="text-link" data-goto="page-cgpa">Open Course History →</button></section>`;

    let nowBody;
    if (!(cur > 0)) nowBody = `<p class="pl-detail">Set your current semester below to see what you are studying now.</p>`;
    else if (!curSem || !curSem.courses.length) nowBody = `<p class="pl-detail">No courses are placed in Semester ${cur} yet.</p>${curSem ? `<button type="button" class="text-link" data-pl-sem="${esc(curSem.id)}">Open Semester ${cur} →</button>` : ''}`;
    else nowBody = `<ul class="pl-now-list">${curSem.courses.map(k => `<li><b>${esc(k.code)}</b><span>${esc(k.name)}</span><em>${n1(k.credits)} cr${k.completed ? ' · completed' : ''}</em></li>`).join('')}</ul>
      <button type="button" class="text-link" data-pl-sem="${esc(curSem.id)}">Open Semester ${cur} →</button>`;
    const nowCard = `<section class="pl-q" aria-labelledby="plQ2"><h3 id="plQ2">What am I studying now?</h3>${cur > 0 ? `<p class="pl-big">Semester ${cur}</p>` : ''}${nowBody}</section>`;

    const remainCard = `<section class="pl-q" aria-labelledby="plQ3"><h3 id="plQ3">What remains?</h3>
      <p class="pl-big">${n1(c.remaining)} <span>credits to go</span></p>
      <p class="pl-detail">${cp.outstanding} compulsory ${plural(cp.outstanding, 'course')} (${n1(cp.outstandingCredits)} credits) not yet recorded or planned.</p>
      <p class="pl-detail">${n1(m.requirements.other.required)} credits beyond the compulsory list<sup>*</sup>.</p></section>`;

    const sug = m.suggestions;
    const nextBody = !sug.length
      ? `<p class="pl-detail">${c.remaining === 0 ? 'Nothing left to plan.' : 'No course is ready to plan yet. Courses appear here once their listed prerequisites are completed or in progress.'}</p>`
      : `<ul class="pl-next">${sug.map(s => `<li><div><b>${esc(s.code)}</b> <span>${esc(s.name)}</span>
          <em>${n1(s.credits)} cr${s.kind === 'elective' ? ' · elective option' : ''}${s.unlocks ? ` · unlocks ${s.unlocks}` : ''}</em></div>
          ${s.canAdd ? `<button type="button" class="btn small ghost" data-pl-add="${esc(s.code)}" data-pl-to="${esc(s.semId)}" aria-label="Add ${esc(s.code)} to Semester ${s.semester}">Add to Sem ${s.semester}</button>` : ''}</li>`).join('')}</ul>
        ${sug.every(s => !s.canAdd) ? '<p class="hint">Add a future semester to place these.</p>' : ''}
        <p class="hint">Ready means every listed prerequisite is completed or in progress. Highest number of courses unlocked first.</p>`;
    const nextCard = `<section class="pl-q pl-q-wide" aria-labelledby="plQ4"><h3 id="plQ4">What could I plan next?</h3>${nextBody}</section>`;

    const counts = m.issueCounts;
    const attention = counts.error + counts.warn;
    const checkHtml = !m.semesters.some(s => s.courses.length)
      ? ''
      : `<section class="pl-check ${counts.error ? 'has-error' : (attention ? 'has-warn' : 'ok')}" aria-labelledby="plCheck"><h3 id="plCheck">Plan check</h3>
        ${m.issues.length
          ? `<p class="pl-detail">${attention ? `${attention} ${plural(attention, 'thing')} to look at.` : 'Nothing needs fixing.'}</p>${issuesListHtml(m.issues, { limit: 6, links: true })}${m.issues.length > 6 ? `<p class="hint">${m.issues.length - 6} more are shown in each semester.</p>` : ''}`
          : '<p class="pl-detail">No problems found in your plan.</p>'}</section>`;

    const mismatch = o.programMismatch ? `<p class="rm-warn pl-mismatch">${esc(o.programMismatch)}</p>` : '';

    return `<div class="pl-head"><h2>Where You Stand</h2>
        <p class="pl-sub">Built from your Course History and the semesters you have planned. Planned courses are never counted as completed.</p></div>
      ${mismatch}
      ${barHtml(m)}
      ${graduationHtml(m)}
      <div class="pl-grid">${completedCard}${nowCard}${remainCard}${nextCard}</div>
      ${checkHtml}
      <details class="pl-reqs"><summary>Requirements in detail</summary>${requirementsHtml(m)}</details>
      <p class="hint pl-foot"><sup>*</sup> Derived: the program total minus the compulsory credits listed in the curriculum data. ${esc(o.dataNote || '')}</p>`;
  }

  /* ---------- semester rows and cards ---------- */
  const PQ_LABEL = { done: 'done', planned: 'planned', late: 'needed first', missing: 'not recorded' };
  function prereqChipsHtml(course) {
    if (!course.prereqsKnown) return `<span class="rm-pq note" title="Prerequisites for a custom course are not entered">Prerequisites not entered</span>`;
    if (!course.prereqs.length && course.prereqsConfirmedNone) return `<span class="rm-pq note" title="The department's course catalogue states that this course has no prerequisites.">No prerequisites (department catalogue)</span>`;
    if (!course.prereqs.length) return `<span class="rm-pq note" title="The curriculum data lists none. That is not a guarantee that none exist.">No prerequisites listed</span>`;
    return course.prereqs.map(p => `<span class="rm-pq ${esc(p.state)}" title="${esc(p.name || p.code)}">${esc(p.code)} · ${esc(PQ_LABEL[p.state])}${p.semester ? ` (Sem ${p.semester})` : ''}</span>`).join('');
  }

  // The line under a planned course: completion, prerequisites, and a Move control for current/future semesters.
  function rowNoteHtml(course, sem, moveTargets) {
    const chips = `${course.completed ? '<span class="rm-pq done" title="Passing grade in your Course History">Completed</span>' : ''}${prereqChipsHtml(course)}`;
    const move = (sem.status !== 'past' && moveTargets && moveTargets.length)
      ? `<label class="rm-move"><span class="sr-only">Move ${esc(course.code)} to another semester</span><select data-move="${esc(course.id)}" aria-label="Move ${esc(course.code)} to another semester"><option value="">Move to…</option>${moveTargets.map(t => `<option value="${esc(t.id)}">Semester ${t.number}</option>`).join('')}</select></label>` : '';
    return `<div class="rm-row-note">${chips}${move}</div>`;
  }

  function semesterNoticeHtml(sem, model) {
    const out = [];
    if (sem.status === 'past') {
      out.push(`<p class="rm-info"><b>Earlier semester.</b> This is part of your history. Changes here do not alter your Course History.${
        sem.record.placed ? ` ${sem.record.completedCount} of ${sem.record.placed} planned ${plural(sem.record.placed, 'course')} ${sem.record.completedCount === 1 ? 'has' : 'have'} a passing grade in your records.` : ''}</p>`);
    }
    if (sem.heavy) out.push(`<p class="rm-info heavy"><b>Heavier than an even pace.</b> ${n1(sem.liveCredits)} credits, against ${n1(model.pace.perSemester)} for a degree spread over ${model.pace.semestersToGraduate} semesters. This compares credits only; it says nothing about how hard the courses are.</p>`);
    const mine = model.issues.filter(i => i.semId === sem.id && i.type !== 'heavy-load');
    if (mine.length) out.push(issuesListHtml(mine));
    return out.join('');
  }

  function cardFlagsHtml(sem, model) {
    const mine = model.issues.filter(i => i.semId === sem.id && i.severity !== 'info');
    const bits = [];
    if (sem.heavy) bits.push('<span class="rm-flag heavy" title="More credits than an even pace">heavy</span>');
    if (mine.some(i => i.severity === 'error')) bits.push(`<span class="rm-flag error" title="${esc(issueText(mine.find(i => i.severity === 'error')))}">fix</span>`);
    else if (mine.filter(i => i.type !== 'heavy-load').length) bits.push(`<span class="rm-flag warn" title="${esc(issueText(mine.find(i => i.type !== 'heavy-load')))}">check</span>`);
    return bits.join('');
  }

  function startNodeHtml(m, o) {
    return `<div class="rm-node rm-node-start" role="group" aria-label="Completed so far"><span class="rm-node-kicker">Completed so far</span>
      <span class="rm-node-big">${n1(m.credits.completed)} cr</span>
      <span class="rm-node-sub">${o && o.gradedCount ? `${o.gradedCount} graded ${plural(o.gradedCount, 'course')}` : 'No graded courses yet'}</span>
      <span class="rm-node-sub">${m.currentSemester > 0 ? `Now: Semester ${m.currentSemester}` : 'Current semester not set'}</span></div>`;
  }

  function endNodeHtml(m) {
    const g = m.graduation, c = m.credits;
    const line = g.state === 'complete' ? 'Requirement met'
      : (g.state === 'covered' ? `Plan reaches ${n1(c.projected)} cr` : (g.state === 'short' ? `Plan reaches ${n1(c.projected)} cr` : 'No plan yet'));
    const sub = g.state === 'short' ? `${n1(g.unplanned)} cr not planned` : (g.state === 'covered' ? `by Semester ${g.lastSemester}` : (g.state === 'no-plan' ? `${n1(c.remaining)} cr remain` : ''));
    return `<div class="rm-node rm-node-end" role="group" aria-label="Degree requirement"><span class="rm-node-kicker">Degree</span>
      <span class="rm-node-big">${n1(c.required)} cr</span><span class="rm-node-sub">${esc(line)}</span>${sub ? `<span class="rm-node-sub">${esc(sub)}</span>` : ''}</div>`;
  }

  root.GradacusPlanView = { esc, issueText, issuesListHtml, overviewHtml, rowNoteHtml, semesterNoticeHtml, cardFlagsHtml, startNodeHtml, endNodeHtml, requirementsHtml, barHtml, graduationHtml };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GradacusPlanView;
})(typeof globalThis !== 'undefined' ? globalThis : this);
