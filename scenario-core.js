/* ======================================================================
   Gradacus: guided academic assistance, pure logic (Cycle 12).

   No DOM, no storage, no network. Loads as a classic <script> (window.GradacusScenario) and is imported by
   src/scenario-core.test.js. Everything here is HYPOTHETICAL: it takes the student's records and plan, works on
   COPIES, and returns a result. It never changes what it was given (the tests pass deeply frozen records), and it has
   no way to save anything.

   It adds no academic rule. The app's own rules are passed in:
     ctx.tally(rows, init)   the CGPA arithmetic (computeStats uses the same function)
     ctx.priorInit(prior)    what the previous record adds before any course
     ctx.status(row)         whether a Course History row counts (integrity-core courseStatus)
     ctx.point(letter)       grade points from the app's scale (null for an unknown letter)
     ctx.parseCredits(v)     the app's rule for a usable credit value
   and, for plans, window.GradacusPlanCore (placement checks, the planning model).

   Policies this file supports, and does not (see cycle-12/POLICIES.md):
     supported    CGPA = sum(grade points x credits) / sum(credits attempted); credits are earned for a grade above F;
                  a repeat REPLACES the earlier attempt (the rule the app already applies), even if the repeat is lower.
     unsupported  best-of-attempts, averaging attempts, grade caps on repeats, limits on repeats, probation or honours
                  thresholds, transfer or waived credits. None of these is guessed.
   ====================================================================== */
(function (root) {
  'use strict';

  const norm = s => String(s == null ? '' : s).trim().toUpperCase();
  const isNum = n => typeof n === 'number' && Number.isFinite(n);
  const r1 = n => Math.round(n * 10) / 10;
  const fmt2 = n => n.toFixed(2);                       // exactly how the CGPA tab writes the CGPA
  const fmtCr = n => String(r1(n));
  const cents = (a, b) => Math.round(Number(a.toFixed(2)) * 100) - Math.round(Number(b.toFixed(2)) * 100);
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
  const dirWord = c => (c > 0 ? 'higher' : c < 0 ? 'lower' : 'the same');

  /* ====================================================================
     1. CGPA scenarios
     ==================================================================== */

  const RULE_LINES = [
    'CGPA = the total of (grade points \u00d7 credits) \u00f7 the total credits attempted, using the grade scale on the CGPA tab.',
    'Credits count as earned for any grade above F.',
    'A repeated course replaces the earlier attempt: only the repeat counts, even if it is lower. This is the rule Gradacus already applies to retakes.'
  ];

  const CREDIT_WORDS = {
    empty: 'Enter the number of credits.',
    'not-a-number': 'Credits must be a number.',
    'not-positive': 'Credits must be above 0.',
    'too-large': 'Credits must be 30 or fewer.'
  };
  const creditsMessage = reason => CREDIT_WORDS[reason] || 'That credit value cannot be used.';
  const label = row => (row && String(row.code || '').trim()) || 'a course without a code';

  function summarise(ctx, rows, init) {
    const t = ctx.tally(rows, init);
    return {
      cgpa: t.attemptedCredits > 0 ? t.qualityPoints / t.attemptedCredits : null,
      qualityPoints: t.qualityPoints, attempted: t.attemptedCredits, earned: t.earnedCredits,
      counted: rows.filter(r => ctx.status(r).counts).length
    };
  }
  const ZERO = { qualityPoints: 0, attemptedCredits: 0, earnedCredits: 0 };

  // spec.entries: [{kind:'grade', courseId, grade} | {kind:'credits', courseId, credits} | {kind:'repeat', courseId, grade}
  //                | {kind:'proposed', code?, credits, grade}]   applied in order, to copies.
  function gradeScenario(ctx, spec) {
    const entries = (spec && Array.isArray(spec.entries)) ? spec.entries : [];
    const records = Array.isArray(ctx.courses) ? ctx.courses : [];
    const prior = ctx.prior || { usable: false };
    const init = ctx.priorInit(prior);
    const actual = summarise(ctx, records, init);

    const rows = records.map(r => Object.assign({}, r));          // copies: the records are never touched
    const byId = new Map(rows.map(r => [String(r.id), r]));
    const original = new Map(records.map(r => [String(r.id), r]));
    const problems = [], applied = [], proposedRows = [];
    let hyp = 0;

    entries.forEach((e, i) => {
      const fail = (reason, message) => problems.push({ index: i, reason, message });
      if (!e || typeof e !== 'object') return fail('bad-entry', 'This step could not be read.');
      const gradeOk = e.kind !== 'credits' && ctx.point(e.grade) !== null && ctx.point(e.grade) !== undefined;
      if (e.kind === 'proposed') {
        if (!gradeOk) return fail('grade-invalid', 'Choose a grade for the proposed course.');
        const cr = ctx.parseCredits(e.credits);
        if (!cr.ok) return fail('credits-invalid', creditsMessage(cr.reason));
        const row = { id: 'hypothetical-' + (++hyp), code: String(e.code || '').trim(), credits: cr.value, grade: e.grade, included: true, replaced: false, repeatOf: null, hypothetical: true };
        rows.push(row); proposedRows.push(row);
        applied.push({ index: i, kind: 'proposed', code: label(row), credits: cr.value, grade: e.grade });
        return;
      }
      const row = byId.get(String(e.courseId));
      if (!row) return fail('course-not-found', 'That course is no longer in your Course History, so this step was left out.');
      const was = original.get(String(e.courseId));
      if (e.kind === 'credits') {
        const cr = ctx.parseCredits(e.credits);
        if (!cr.ok) return fail('credits-invalid', creditsMessage(cr.reason));
        if (row.replaced || row.included === false) return fail('not-counted', label(row) + ' is not counted toward your CGPA right now (an earlier attempt, or switched off), so its credits would change nothing.');
        applied.push({ index: i, kind: 'credits', code: label(row), before: was.credits, credits: cr.value });
        row.credits = cr.value;
        return;
      }
      if (e.kind === 'grade') {
        if (!gradeOk) return fail('grade-invalid', 'Choose a grade to try.');
        const before = row.grade;
        row.grade = e.grade;
        const st = ctx.status(row);
        if (!st.counts) {
          row.grade = before;
          if (st.reason === 'excluded-by-student') return fail('not-counted', label(row) + ' is switched off in Course History (or is an earlier attempt that was replaced), so a grade would not count. Switch it on there to explore it.');
          if (st.reason === 'credits-invalid') return fail('credits-unusable', label(row) + ' has no usable credit value in Course History. Fix the credits there, or add a "different credits" step first.');
          return fail('grade-invalid', 'That grade cannot be used.');
        }
        applied.push({ index: i, kind: 'grade', code: label(row), before: was.grade || '', grade: e.grade });
        return;
      }
      if (e.kind === 'repeat') {
        if (!gradeOk) return fail('grade-invalid', 'Choose the grade you would get when repeating.');
        if (!ctx.status(row).counts) {
          return fail('not-graded', label(row) + ' has no counted grade to replace' + (row.replaced ? ' (it is already an earlier attempt)' : '') + '. For a course with no grade, use "A different grade".');
        }
        const earlier = row.grade;
        row.replaced = true; row.included = false;                           // the earlier attempt no longer counts
        const retake = { id: 'hypothetical-' + (++hyp), code: row.code, credits: row.credits, grade: e.grade, included: true, replaced: false, repeatOf: row.id, hypothetical: true };
        rows.push(retake);
        applied.push({ index: i, kind: 'repeat', code: label(row), before: earlier, grade: e.grade, credits: row.credits });
        return;
      }
      fail('bad-entry', 'This step could not be read.');
    });

    const hypo = summarise(ctx, rows, init);
    let proposed = null;
    if (proposedRows.length) {
      const t = ctx.tally(proposedRows, ZERO);
      proposed = { count: proposedRows.length, credits: t.attemptedCredits, earned: t.earnedCredits, gpa: t.attemptedCredits > 0 ? t.qualityPoints / t.attemptedCredits : null, qualityPoints: t.qualityPoints };
    }
    let delta = null, word = null;
    if (isNum(actual.cgpa) && isNum(hypo.cgpa)) { const c = cents(hypo.cgpa, actual.cgpa); delta = c / 100; word = dirWord(c); }
    const earnedDelta = r1(hypo.earned) - r1(actual.earned);

    return {
      kind: 'hypothetical', active: applied.length > 0,
      actual, hypothetical: hypo, delta, word, earnedDelta, proposed,
      applied, problems,
      explanation: explainGrades(ctx, { prior, actual, hypo, applied, problems, records, proposed })
    };
  }

  function explainGrades(ctx, o) {
    const { prior, actual, hypo, applied, problems, records } = o;
    const counted = records.filter(r => ctx.status(r).counts);
    const notCounted = { replaced: 0, off: 0, none: 0, bad: 0 };
    records.forEach(r => {
      const s = ctx.status(r);
      if (s.counts) return;
      if (r && r.replaced) notCounted.replaced++;
      else if (s.reason === 'excluded-by-student') notCounted.off++;
      else if (s.reason === 'no-grade') notCounted.none++;
      else notCounted.bad++;
    });

    const recordsUsed = [];
    if (prior && prior.usable) recordsUsed.push('Your previous record: CGPA ' + fmt2(prior.cgpa) + ' over ' + fmtCr(prior.credits) + ' credits (entered by you, not checked by Gradacus).');
    recordsUsed.push(plural(counted.length, 'graded course') + ' in Course History that count toward your CGPA.');
    const changedIds = new Set(applied.filter(a => a.kind !== 'proposed').map(a => a.code));
    if (changedIds.size) recordsUsed.push('Changed only in this scenario, not in your records: ' + [...changedIds].join(', ') + '.');
    if (applied.some(a => a.kind === 'proposed')) recordsUsed.push(plural(applied.filter(a => a.kind === 'proposed').length, 'proposed course') + ' you typed in here. Not in your records.');

    const assumptions = applied.map(a => {
      if (a.kind === 'grade') return 'Assumed ' + a.code + ' earns ' + a.grade + (a.before ? ' instead of the ' + a.before + ' you have recorded.' : ' (you have no grade recorded for it yet).');
      if (a.kind === 'credits') return 'Assumed ' + a.code + ' is worth ' + fmtCr(a.credits) + ' credits instead of the ' + (a.before === '' || a.before == null ? 'unrecorded' : fmtCr(parseFloat(a.before)) ) + ' recorded.';
      if (a.kind === 'repeat') return 'Assumed repeating ' + a.code + ' earns ' + a.grade + ' for ' + fmtCr(a.credits) + ' credits. It replaces your earlier ' + a.before + ', even if the new grade is lower.';
      return 'Assumed a proposed ' + (a.code === 'a course without a code' ? 'course' : a.code) + ' of ' + fmtCr(a.credits) + ' credits earns ' + a.grade + '.';
    });
    if (applied.length) {
      assumptions.push('Every other grade and credit value is exactly as recorded.');
      assumptions.push('A grade typed in here is a number to calculate with. It is not a prediction, and nothing guarantees it.');
    }

    const missing = [];
    if (!(prior && prior.usable)) {
      if (prior && prior.problem === 'incomplete') missing.push('Previous CGPA and previous credits are used together, and only one is filled in, so neither is included.');
      else if (prior && (prior.problem === 'cgpa-invalid' || prior.problem === 'credits-invalid')) missing.push('Your previous record has a value that cannot be used, so it is not included.');
      else missing.push('No previous record is entered, so only the courses in Course History are used.');
    }
    if (notCounted.none) missing.push(plural(notCounted.none, 'course') + ' in Course History ' + (notCounted.none === 1 ? 'has' : 'have') + ' no grade, so ' + (notCounted.none === 1 ? 'it is' : 'they are') + ' in neither figure (unless a step above gives ' + (notCounted.none === 1 ? 'it' : 'them') + ' a grade).');
    if (notCounted.bad) missing.push(plural(notCounted.bad, 'course') + ' ' + (notCounted.bad === 1 ? 'has' : 'have') + ' a grade or credit value that cannot be used and ' + (notCounted.bad === 1 ? 'is' : 'are') + ' left out of both.');
    if (!isNum(actual.cgpa)) missing.push('There are no graded courses yet, so there is no recorded CGPA to compare with.');
    problems.forEach(p => missing.push('A step was left out: ' + p.message));

    const formula = {
      recorded: line(actual),
      scenario: line(hypo)
    };
    function line(s) {
      return s.attempted > 0 ? fmt2(s.qualityPoints) + ' quality points \u00f7 ' + fmtCr(s.attempted) + ' credits = ' + fmt2(s.cgpa) : 'No credits yet, so no CGPA.';
    }
    return { label: 'Hypothetical', recordsUsed, assumptions, rule: RULE_LINES.slice(), formula, missing, notCounted };
  }

  /* ====================================================================
     2. Plan scenarios (work on a copy of the roadmap)
     ==================================================================== */

  function core() {
    if (!root.GradacusPlanCore) throw new Error('plan-core.js is required');
    return root.GradacusPlanCore;
  }
  const cloneSems = sems => sems.map(s => Object.assign({}, s, { codes: s.codes.slice() }));
  function courseText(ctx, id) {
    const i = ctx.info(id);
    return i && i.code && norm(i.code) !== 'CUSTOM' ? i.code : (i && i.name) || String(id);
  }

  function describeGraduation(m) {
    const g = m.graduation, req = m.credits.required;
    if (g.state === 'complete') return 'Your degree credits are complete.';
    if (g.state === 'covered') return 'The plan covers the remaining credits, reaching ' + fmtCr(g.projected) + ' of ' + fmtCr(req) + ' by Semester ' + g.lastSemester + '.';
    if (g.state === 'short') return 'The plan reaches ' + fmtCr(g.projected) + ' of ' + fmtCr(req) + ' credits by Semester ' + g.lastSemester + '; ' + fmtCr(g.unplanned) + ' credits are not planned yet.';
    if (g.state === 'no-plan') return 'Nothing is planned yet; ' + fmtCr(g.remaining) + ' credits remain.';
    return 'The degree total is not known, so the plan cannot be compared with it.';
  }

  const issueKey = i => [i.type, i.code || i.id || '', i.prereq || '', i.semester || ''].join('|');

  // edits: [{type:'leave-out', id} | {type:'move', id, toSemId} | {type:'add', id, toSemId}]
  function planScenario(planCtx, spec) {
    const PC = core();
    const edits = (spec && Array.isArray(spec.edits)) ? spec.edits : [];
    const base = PC.buildModel(planCtx);
    let sems = cloneSems(planCtx.semesters);
    const problems = [], changes = [];
    const cap = (planCtx.options && planCtx.options.maxCoursesPerSemester) || PC.DEFAULTS.maxCoursesPerSemester;
    const ctxNow = () => Object.assign({}, planCtx, { semesters: sems });
    const semOf = id => sems.find(s => s.codes.includes(id));
    const credOf = id => { const i = planCtx.info(id); const n = i ? parseFloat(i.credits) : 0; return Number.isFinite(n) && n > 0 ? n : 0; };

    edits.forEach((e, idx) => {
      const fail = (reason, message) => problems.push({ index: idx, reason, message });
      if (!e || !e.type) return fail('bad-edit', 'This step could not be read.');
      const name = courseText(planCtx, e.id);
      const here = semOf(e.id);
      if (e.type === 'leave-out') {
        if (!here) return fail('not-planned', name + ' is not planned in any semester, so there is nothing to leave out.');
        if (PC.statusOfNumber(ctxNow(), here.number) === 'past') return fail('past-semester', name + ' is in Semester ' + here.number + ', which is an earlier semester. Earlier semesters are history, not plan.');
        here.codes = here.codes.filter(c => c !== e.id);
        changes.push({ type: 'leave-out', id: e.id, text: 'Leave ' + name + ' out of Semester ' + here.number + ' (' + fmtCr(credOf(e.id)) + ' credits).' });
        return;
      }
      if (e.type === 'move' || e.type === 'add') {
        const to = sems.find(s => s.id === e.toSemId);
        if (!to) return fail('no-semester', 'That semester does not exist.');
        if (PC.statusOfNumber(ctxNow(), to.number) === 'past') return fail('past-semester', 'Semester ' + to.number + ' is an earlier semester. Earlier semesters are history, not plan.');
        if (e.type === 'move' && !here) return fail('not-planned', name + ' is not planned in any semester yet. Use "Add a course" instead.');
        if (e.type === 'add' && here) return fail('already-planned', name + ' is already planned in Semester ' + here.number + '. Use "Move a course" instead.');
        if (e.type === 'move' && PC.statusOfNumber(ctxNow(), here.number) === 'past') return fail('past-semester', name + ' is in an earlier semester, which is history, not plan.');
        const r = PC.placeCourse(ctxNow(), e.id, e.toSemId);
        if (!r.ok) {
          if (r.reason === 'full') return fail('full', 'Semester ' + to.number + ' already has ' + cap + ' courses, the most the roadmap allows.');
          if (r.reason === 'same-semester') return fail('same-semester', name + ' is already in Semester ' + to.number + '.');
          if (r.reason === 'already-planned') return fail('already-planned', name + ' is already planned in Semester ' + r.where + '.');
          if (r.reason === 'blocked') return fail('blocked', r.blockers.map(b => PC.blockerMessage(ctxNow(), b)).join(' '));
          return fail(r.reason || 'blocked', name + ' cannot go there.');
        }
        const from = here ? here.number : null;
        sems = r.semesters;
        changes.push({ type: e.type, id: e.id, text: e.type === 'move'
          ? 'Move ' + name + ' from Semester ' + from + ' to Semester ' + to.number + '.'
          : 'Add ' + name + ' to Semester ' + to.number + ' (' + fmtCr(credOf(e.id)) + ' credits).' });
        return;
      }
      fail('bad-edit', 'This step could not be read.');
    });

    const scenario = PC.buildModel(ctxNow());
    const cr = (m, k) => m.credits[k];
    const row = (id, text, b, s, unit) => ({ id, label: text, base: b, scenario: s, delta: r1(s - b), word: dirWord(Math.round((s - b) * 10)), unit: unit || 'credits' });
    const rows = [
      row('completed', 'Credits completed (from your records)', cr(base, 'completed'), cr(scenario, 'completed')),
      row('committed', 'Credits in progress or planned', cr(base, 'committed'), cr(scenario, 'committed')),
      row('projected', 'Credits reached if the plan is followed', cr(base, 'projected'), cr(scenario, 'projected')),
      row('unplanned', 'Credits still not planned', cr(base, 'unplanned'), cr(scenario, 'unplanned')),
      row('outstanding', 'Compulsory course credits not placed in any semester', base.requirements.compulsory.outstandingCredits, scenario.requirements.compulsory.outstandingCredits)
    ];
    const semNums = [...new Set(base.semesters.concat(scenario.semesters).filter(s => s.status !== 'past').map(s => s.number))].sort((a, b) => a - b);
    const loads = semNums.map(n => {
      const b = base.semesters.find(s => s.number === n), s = scenario.semesters.find(x => x.number === n);
      return { number: n, status: (s || b).status, baseCredits: b ? b.credits : 0, scenarioCredits: s ? s.credits : 0, baseCount: b ? b.count : 0, scenarioCount: s ? s.count : 0,
        changed: !b || !s || b.credits !== s.credits || b.count !== s.count };
    });
    const sev = i => i.severity === 'error' || i.severity === 'warn';
    const baseKeys = new Set(base.issues.filter(sev).map(issueKey)), scenKeys = new Set(scenario.issues.filter(sev).map(issueKey));
    const newIssues = scenario.issues.filter(i => sev(i) && !baseKeys.has(issueKey(i)));
    const resolvedIssues = base.issues.filter(i => sev(i) && !scenKeys.has(issueKey(i)));

    return {
      kind: 'hypothetical', active: changes.length > 0, base, scenario, semesters: cloneSems(sems), rows, loads, changes, problems,
      graduation: { base: describeGraduation(base), scenario: describeGraduation(scenario) },
      newIssues, resolvedIssues,
      explanation: explainPlan(planCtx, base, scenario, changes, problems)
    };
  }

  function explainPlan(planCtx, base, scenario, changes, problems) {
    const meta = root.GRADACUS_CURRICULUM || {};
    const planned = base.semesters.filter(s => s.status !== 'past' && s.count > 0);
    const recordsUsed = [
      'Credits completed: ' + fmtCr(base.credits.completed) + ' of ' + fmtCr(base.credits.required) + ' (Course History plus any previous credits you entered).',
      planned.length ? 'Your saved roadmap: ' + plural(planned.reduce((a, s) => a + s.count, 0), 'course') + ' in Semesters ' + planned[0].number + (planned.length > 1 ? ' to ' + planned[planned.length - 1].number : '') + '.' : 'Your saved roadmap has no planned courses.',
      'Course credits and prerequisites from the curriculum data' + (meta.version ? ' (version ' + meta.version + ')' : '') + '.'
    ];
    const assumptions = changes.map(c => c.text);
    assumptions.push('Everything else in your roadmap stays as saved.');
    assumptions.push('A prerequisite must be completed, or planned in a strictly earlier semester. The data lists no co-requisites, so the same semester is not allowed.');
    assumptions.push('Any course is assumed to be offered in any semester: the data has no offering schedule.');
    assumptions.push('Required credits per degree and the pace of ' + fmtCr(base.pace.perSemester) + ' credits per semester come from the roadmap (the pace figure is not in the curriculum data).');
    const rule = [
      'Credits still needed = degree credits \u2212 credits completed.',
      'Credits not planned = credits still needed \u2212 (credits in progress + credits planned). A completed course is never counted as planned.',
      'A course is only moved or added where the roadmap\u2019s own prerequisite check allows it.'
    ];
    const missing = [];
    if (base.requirements.priorUnmatched) missing.push('Previous credits (' + fmtCr(base.requirements.priorCredits) + ') are a number, not a course list, so some courses shown as "not placed" may already be done.');
    if (base.requirements.other.derived) missing.push('The data states no elective requirement. "Other credits" is the degree total minus the listed compulsory credits.');
    if (planCtx.semesters.some(s => s.codes.some(id => { const i = planCtx.info(id); return i && i.isCustom; }))) missing.push('Custom courses have no prerequisite data, so they cannot be checked.');
    problems.forEach(p => missing.push('A step was left out: ' + p.message));
    return { label: 'Hypothetical', recordsUsed, assumptions, rule, missing };
  }

  // Courses that could be added to the scenario: in the curriculum, not completed, not already planned in the scenario.
  function addCandidates(planCtx, semesters) {
    const PC = core();
    const sems = semesters || planCtx.semesters;
    const done = PC.completedSet(planCtx);
    const placed = PC.placements(Object.assign({}, planCtx, { semesters: sems }));
    const cur = planCtx.curriculum || {};
    const seen = new Set(), out = [];
    [['foundation', cur.foundation], ['core', cur.core], ['elective', cur.elective]].forEach(([group, list]) => (list || []).forEach(c => {
      const k = norm(c);
      if (!k || seen.has(k)) return; seen.add(k);
      const info = planCtx.info(k);
      if (!info || done.has(k) || placed.has(k)) return;
      out.push({ code: k, name: info.name, credits: parseFloat(info.credits) || 0, group });
    }));
    return out;
  }

  /* ====================================================================
     3. Prerequisite chain
     ==================================================================== */

  function prerequisiteChain(planCtx, rawCode) {
    const PC = core();
    const code = norm(rawCode);
    const info = planCtx.info(code);
    if (!code || !info) return { ok: false, reason: 'unknown-course', message: (code || 'That course') + ' is not in the curriculum data, so its prerequisites cannot be looked up.' };
    const done = PC.completedSet(planCtx);
    const place = PC.placements(planCtx);
    const cur = Number.isInteger(planCtx.currentSemester) ? planCtx.currentSemester : 0;
    const firstOpen = cur + 1;
    const nodes = new Map(), missing = [], notes = [];

    function stateOf(c) {
      if (done.has(c)) return { state: 'done' };
      const at = place.get(c);
      if (!at) return { state: 'not-planned' };
      const st = PC.statusOfNumber(planCtx, at.number);
      return st === 'current' ? { state: 'in-progress', semester: at.number }
        : st === 'future' ? { state: 'planned', semester: at.number } : { state: 'past-unrecorded', semester: at.number };
    }
    function visit(c, depth, stack) {
      if (nodes.has(c)) { const n = nodes.get(c); if (depth > n.depth) n.depth = depth; return n; }
      const ci = planCtx.info(c);
      const pl = PC.prereqList(planCtx, c);
      const node = Object.assign({ code: c, name: ci ? ci.name : '', credits: ci ? (parseFloat(ci.credits) || 0) : 0, depth, known: pl.known, listed: pl.codes.slice(), inData: !!ci }, stateOf(c));
      nodes.set(c, node);
      if (!ci) { missing.push(c + ' is not in the curriculum data, so its own prerequisites are unknown.'); return node; }
      if (!pl.known) missing.push('Prerequisites have not been entered for ' + c + ', so they cannot be checked.');
      if (node.state !== 'done') pl.codes.forEach(p => { if (stack.includes(p)) { notes.push('The data lists ' + c + ' and ' + p + ' as needing each other; the loop was not followed.'); return; } visit(p, depth + 1, stack.concat(c)); });
      return node;
    }
    const root_ = visit(code, 0, []);

    // earliest semester: a course goes strictly after its prerequisites; completed ones are already behind us
    const memo = new Map();
    function earliest(c, stack) {
      if (memo.has(c)) return memo.get(c);
      const n = nodes.get(c);
      let v;
      if (!n || n.state === 'done') v = 0;
      else if (n.state === 'in-progress') v = n.semester;
      else if (stack.includes(c)) v = firstOpen;
      else {
        v = firstOpen;
        n.listed.forEach(p => { const pe = earliest(p, stack.concat(c)); if (pe + 1 > v) v = pe + 1; });
      }
      memo.set(c, v); return v;
    }
    nodes.forEach((n, c) => { n.earliest = earliest(c, []); });

    // an order in which every course follows its prerequisites (deepest first); only what is still to do
    const order = [], seen = new Set();
    (function walk(c) {
      const n = nodes.get(c);
      if (!n || seen.has(c) || n.state === 'done') return;
      seen.add(c);
      n.listed.forEach(walk);
      if (c !== code) order.push(c);
    })(code);

    const rootNode = nodes.get(code);
    const noneListed = rootNode.known && rootNode.listed.length === 0;
    return {
      ok: true,
      course: { code, name: info.name, credits: parseFloat(info.credits) || 0 },
      state: rootNode.state, semester: rootNode.semester || null,
      nodes: [...nodes.values()].sort((a, b) => a.depth - b.depth || a.code.localeCompare(b.code)),
      order: order.map(c => nodes.get(c)),
      earliestSemester: rootNode.state === 'done' ? null : rootNode.earliest,
      noneListed, missing, notes,
      explanation: {
        label: 'From the curriculum data',
        recordsUsed: ['Prerequisites listed in the curriculum data' + ((root.GRADACUS_CURRICULUM || {}).version ? ' (version ' + root.GRADACUS_CURRICULUM.version + ')' : '') + ', followed back through every course that needs another.', 'Your completed courses and your saved roadmap, to say which prerequisites are done, planned or not placed.'],
        assumptions: ['A prerequisite must be completed or in a strictly earlier semester (the data lists no co-requisites).', 'Every course is assumed available every semester (the data has no offering schedule), so the earliest semester is a lower bound, not a promise.', 'Courses taken before Gradacus without a code cannot be recognised, so one shown as "not placed" may already be done.'],
        rule: ['Earliest semester = one after the latest of its prerequisites\u2019 earliest semesters, and never earlier than Semester ' + firstOpen + ' (the next semester after your current one).'],
        missing: missing.concat(noneListed ? ['No prerequisites are listed for ' + code + '. The data cannot tell "none" from "not recorded", so check the official plan.'] : [])
      }
    };
  }

  /* ====================================================================
     4. Guidance: what to examine next, each tied to a fact in the records
     ==================================================================== */

  const list = codes => codes.length <= 3 ? codes.join(', ') : codes.slice(0, 3).join(', ') + ' and ' + (codes.length - 3) + ' more';

  // inputs: { plan (buildModel result), invalid:[{id,code}], priorProblem, ungradedCurrent:[{id,code}], planCtx }
  // Returns actions in a fixed order. Each says WHAT to look at, WHY (the evidence), and which tool it opens with what preset.
  function buildGuidance(inputs, opts) {
    const o = Object.assign({ perPage: 4 }, opts || {});
    const plan = inputs.plan || { issues: [], requirements: { compulsory: { outstanding: 0, outstandingCredits: 0 } }, graduation: { state: 'unknown' }, credits: {}, semesters: [] };
    const acts = [];
    const add = a => { if (!acts.some(x => x.id === a.id)) acts.push(a); };

    const invalid = inputs.invalid || [];
    if (invalid.length) add({ id: 'review-invalid', page: 'cgpa', kind: 'review-record', title: 'Review values that cannot be used',
      evidence: plural(invalid.length, 'course') + ' in Course History ' + (invalid.length === 1 ? 'has' : 'have') + ' a grade or credit value that cannot be used (' + list(invalid.map(x => x.code || 'no code')) + '), so ' + (invalid.length === 1 ? 'it is' : 'they are') + ' left out of your CGPA.',
      tool: 'goto', preset: { page: 'page-cgpa', target: 'courseTable' } });
    if (inputs.priorProblem === 'incomplete') add({ id: 'review-prior', page: 'cgpa', kind: 'review-record', title: 'Complete your previous record',
      evidence: 'Only one of previous CGPA and previous credits is filled in. They are used together, so neither is in your CGPA yet.', tool: 'goto', preset: { page: 'page-cgpa', target: 'priorCgpa' } });

    const ungraded = inputs.ungradedCurrent || [];
    if (ungraded.length) add({ id: 'explore-current', page: 'cgpa', kind: 'explore-grades', title: 'Try grades for this semester\u2019s courses',
      evidence: list(ungraded.map(x => x.code)) + (ungraded.length === 1 ? ' is' : ' are') + ' in your current semester with no grade recorded yet, so ' + (ungraded.length === 1 ? 'it is' : 'they are') + ' not in your CGPA.',
      // a course that has a row in Course History is tried as "a different grade"; one that was never entered there is tried as a proposed course
      tool: 'grades', preset: ungraded[0].id != null ? { kind: 'grade', courseId: ungraded[0].id } : { kind: 'proposed', code: ungraded[0].code, credits: ungraded[0].credits } });

    const errs = plan.issues.filter(i => i.severity === 'error');
    errs.slice(0, 1).forEach(i => add({ id: 'order-' + i.id, page: 'planner', kind: 'examine-arrangement', title: 'Examine the order of ' + i.code,
      evidence: i.code + ' is planned in Semester ' + i.semester + ', but its prerequisite ' + i.prereq + ' is planned in Semester ' + i.prereqSemester + '.',
      tool: 'plan', preset: { type: 'move', id: i.id } }));
    plan.issues.filter(i => i.type === 'heavy-load').slice(0, 1).forEach(i => add({ id: 'load-' + i.semester, page: 'planner', kind: 'examine-arrangement', title: 'Examine Semester ' + i.semester + ' as an arrangement',
      evidence: 'Semester ' + i.semester + ' lists ' + fmtCr(i.credits) + ' credits, more than an even pace of ' + fmtCr(i.pace) + '. This compares credits only; it is not a judgement of difficulty.',
      tool: 'plan', preset: { type: 'leave-out', semId: i.semId } }));
    plan.issues.filter(i => i.type === 'empty-gap').slice(0, 1).forEach(i => add({ id: 'gap-' + i.semester, page: 'planner', kind: 'examine-arrangement', title: 'Look at the empty Semester ' + i.semester,
      evidence: 'Semester ' + i.semester + ' has no courses, but a later semester does.', tool: 'plan', preset: { type: 'move' } }));

    const unv = plan.issues.filter(i => i.type === 'prereq-unverified');
    if (unv.length) { const i = unv[0]; add({ id: 'prereq-' + i.code, page: 'planner', kind: 'review-prerequisite', title: 'Review the prerequisites of ' + i.code,
      evidence: i.code + ' lists ' + i.prereq + ' as a prerequisite, and ' + i.prereq + ' is neither completed in your records nor planned.' + (unv.length > 1 ? ' ' + (unv.length - 1) + ' more planned course' + (unv.length > 2 ? 's have' : ' has') + ' a similar gap.' : ''),
      tool: 'prereq', preset: { code: i.code } }); }

    const comp = plan.requirements.compulsory;
    if (comp.outstanding > 0) add({ id: 'requirements', page: 'planner', kind: 'check-requirements', title: 'Check outstanding degree requirements',
      evidence: plural(comp.outstanding, 'compulsory course') + ' (' + fmtCr(comp.outstandingCredits) + ' credits) ' + (comp.outstanding === 1 ? 'is' : 'are') + ' not completed and not placed in any semester. Credits from before Gradacus may already cover some.',
      tool: 'plan', preset: { type: 'add' } });

    const rank = { 'review-record': 0, 'explore-grades': 1, 'examine-arrangement': 2, 'review-prerequisite': 3, 'check-requirements': 4 };
    acts.sort((a, b) => rank[a.kind] - rank[b.kind]);
    return { cgpa: acts.filter(a => a.page === 'cgpa').slice(0, o.perPage), planner: acts.filter(a => a.page === 'planner').slice(0, o.perPage), all: acts };
  }

  root.GradacusScenario = {
    RULE_LINES, gradeScenario, planScenario, addCandidates, prerequisiteChain, buildGuidance, describeGraduation,
    creditsMessage, fmt2, fmtCr
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GradacusScenario;
})(typeof globalThis !== 'undefined' ? globalThis : this);
