/* ======================================================================
   Gradacus: academic insights and historical analysis, pure logic (Cycle 11).

   No DOM and no storage, so this loads as a classic <script> (window.GradacusInsights) and is imported by
   src/insights-core.test.js. It READS the student's records and roadmap; it never changes them.

   It adds no academic rule of its own. Whatever the app already decides is passed in:
     ctx.tally(rows, init)  the app's CGPA arithmetic (computeStats uses the same function)
     ctx.priorInit(prior)   what the previous record adds before any course (computeStats uses the same function)
     ctx.status(row)        the app's "does this course count" test (integrity-core courseStatus)
     ctx.point(letter)      grade points from the app's grade scale (null for an unknown letter)
     ctx.overall            the app's own CGPA and earned credits, used only to check that this model reconciles with it

   What the records contain, and what they do not (see cycle-11/DATA-INTERPRETATION.md):
     - A Course History row has a code, credits, a grade and flags. It has NO semester and NO date.
     - The only link between a row and a semester is the roadmap: a row belongs to the lowest-numbered roadmap
       semester that lists its course code. A graded row that no semester lists is reported as "not placed".
     - No snapshot of an earlier CGPA is stored. "CGPA after Semester N" is REBUILT from today's grades and placements,
       counting the previous record first and then each placed semester in number order.
     - Edits to a grade are not logged. The only recorded change to a record is a retake (an earlier attempt is replaced).
   Nothing here predicts, ranks, or explains why a number moved.
   ====================================================================== */
(function (root) {
  'use strict';

  const OPTIONS = {
    minGradedForSemesterGpa: 2,   // a semester GPA from one course is shown, but not compared
    minGradedForSpread: 3,        // "grades vary" needs at least this many graded courses in the semester
    minSemestersForSpan: 3,       // a change "across" semesters needs at least this many recorded semesters
    maxRetakesListed: 5
  };

  const norm = s => String(s == null ? '' : s).trim().toUpperCase();
  // Figures are shown with toFixed(2), exactly as the CGPA tab shows the CGPA, and compared as shown.
const r2 = n => Number(n.toFixed(2));
  const round1 = n => Math.round(n * 10) / 10;
  const isNum = n => typeof n === 'number' && Number.isFinite(n);
  const cents = (a, b) => Math.round(r2(a) * 100) - Math.round(r2(b) * 100);   // difference of two figures as shown (2 decimals), in hundredths
  const fmt2 = n => n.toFixed(2);
  const fmtCr = n => String(round1(n));
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));

  /* ---------- building the history ---------- */

  function emptyCounts() { return {}; }
  function addCount(map, letter) { map[letter] = (map[letter] || 0) + 1; }

  function rowState(ctx, c) {
    const st = ctx.status(c);
    if (st.counts) return 'counted';
    if (c && c.replaced) return 'replaced';
    if (st.reason === 'excluded-by-student') return 'excluded';
    if (st.reason === 'no-grade') return 'no-grade';
    return 'invalid';
  }

  function summarise(ctx, rows) {
    const counted = rows.filter(r => r.state === 'counted');
    const t = ctx.tally(counted.map(r => r.course), { qualityPoints: 0, attemptedCredits: 0, earnedCredits: 0 });
    const counts = emptyCounts();
    counted.forEach(r => addCount(counts, r.grade));
    return {
      counted: counted.length,
      attempted: t.attemptedCredits, earned: t.earnedCredits, qualityPoints: t.qualityPoints,
      gpa: t.attemptedCredits > 0 ? t.qualityPoints / t.attemptedCredits : null,
      gradeCounts: counts
    };
  }

  // ctx: { courses, semesters:[{id,number,courses:[{key,code,credits}]}], prior, status, point, tally, scaleOrder, overall }
  function buildHistory(ctx) {
    const courses = Array.isArray(ctx.courses) ? ctx.courses : [];
    const prior = ctx.prior || { usable: false, cgpa: null, credits: null, problem: null };
    const sems = (ctx.semesters || []).slice().sort((a, b) => a.number - b.number);

    // The first semester (lowest number) that lists a course is where that course lives; later listings are not counted again.
    const home = new Map();
    const placed = sems.map(s => {
      const seen = new Set(), list = [];
      (s.courses || []).forEach(p => {
        const key = norm(p.key);
        if (!key || seen.has(key) || home.has(key)) return;
        seen.add(key); home.set(key, s.number);
        list.push({ key, code: p.code || key, credits: isNum(p.credits) && p.credits > 0 ? p.credits : null });
      });
      return { s, list };
    });

    // every Course History row goes to exactly one place: a semester, or "not placed"
    const rowsBySem = new Map(), unplacedRows = [];
    courses.forEach(c => {
      if (!c || typeof c !== 'object') return;
      const key = norm(c.code);
      const row = {
        id: c.id, code: String(c.code || '').trim() || '(no code)', credits: c.credits, grade: c.grade || '',
        state: rowState(ctx, c), course: c, repeatOf: c.repeatOf || null
      };
      const n = key ? home.get(key) : undefined;
      if (n === undefined) unplacedRows.push(row);
      else { if (!rowsBySem.has(n)) rowsBySem.set(n, []); rowsBySem.get(n).push(row); }
    });

    const semesters = placed.map(({ s, list }) => {
      const rows = rowsBySem.get(s.number) || [];
      const sum = summarise(ctx, rows);
      const gradedKeys = new Set(rows.filter(r => r.state === 'counted').map(r => norm(r.code)));
      const missing = list.filter(p => !gradedKeys.has(p.key)).map(p => p.code);
      const known = list.filter(p => p.credits !== null);
      let status;
      if (sum.counted === 0) status = list.length || rows.length ? 'planned' : 'empty';
      else status = missing.length === 0 ? 'recorded' : 'partial';
      return Object.assign({
        id: s.id, number: s.number, label: 'Semester ' + s.number, status,
        placedCount: list.length, plannedCredits: known.length ? known.reduce((a, p) => a + p.credits, 0) : null,
        plannedCreditsComplete: list.length > 0 && known.length === list.length,
        missing, rows
      }, sum);
    });

    // CGPA progression: previous record first, then each recorded semester in order. Same arithmetic as the CGPA.
    const history = semesters.filter(s => s.status === 'recorded' || s.status === 'partial');
    const start = ctx.priorInit(prior);
    let qp = start.qualityPoints, att = start.attemptedCredits, earn = start.earnedCredits;
    history.forEach(s => {
      qp += s.qualityPoints; att += s.attempted; earn += s.earned;
      s.cumulative = { cgpa: att > 0 ? qp / att : null, attempted: att, earned: earn };
    });
    const progression = [];
    if (prior.usable) progression.push({ kind: 'prior', label: 'Previous record', short: 'Prev', number: 0, cgpa: prior.cgpa, semesterGpa: null, partial: false });
    history.forEach(s => progression.push({
      kind: 'semester', label: s.label, short: 'S' + s.number, number: s.number, cgpa: s.cumulative.cgpa, semesterGpa: s.gpa, partial: s.status === 'partial'
    }));

    const unplaced = Object.assign({ rows: unplacedRows }, summarise(ctx, unplacedRows));

    // the one recorded kind of change: a retake replaces an earlier attempt
    const byId = new Map(courses.filter(c => c && c.id != null).map(c => [c.id, c]));
    const retakes = [];
    courses.forEach(c => {
      if (!c || !c.repeatOf) return;
      const earlier = byId.get(c.repeatOf);
      if (!earlier) return;
      const key = norm(c.code);
      retakes.push({
        code: String(c.code || '').trim() || '(no code)',
        earlier: { grade: earlier.grade || '', counts: ctx.status(earlier).counts },
        retake: { grade: c.grade || '', counts: ctx.status(c).counts },
        semester: key && home.has(key) ? home.get(key) : null,
        replaced: !!earlier.replaced
      });
    });

    // letters present anywhere, in scale order, for the distribution table
    const order = ctx.scaleOrder || [];
    const present = new Set();
    semesters.forEach(s => Object.keys(s.gradeCounts).forEach(l => present.add(l)));
    Object.keys(unplaced.gradeCounts).forEach(l => present.add(l));
    const letters = order.filter(l => present.has(l));

    const overall = ctx.overall || { cgpa: null, earnedCredits: 0 };
    const allCounted = history.reduce((a, s) => a + s.counted, 0) + unplaced.counted;
    const hasAnyRecord = prior.usable || allCounted > 0;
    let reconciles = true;
    if (isNum(overall.cgpa)) {
      // Rebuilt overall = previous record + every semester + the unplaced rows, in the same arithmetic.
      const rebuilt = (att + unplaced.attempted) > 0 ? (qp + unplaced.qualityPoints) / (att + unplaced.attempted) : null;
      reconciles = isNum(rebuilt) && Math.abs(rebuilt - overall.cgpa) < 1e-9 &&
        Math.abs((earn + unplaced.earned) - overall.earnedCredits) < 1e-9;
    }

    const countedRows = courses.length ? courses.map(c => rowState(ctx, c)) : [];
    const totals = {
      counted: allCounted,
      attempted: (prior.usable ? prior.credits : 0) + history.reduce((a, s) => a + s.attempted, 0) + unplaced.attempted,
      earned: isNum(overall.earnedCredits) ? overall.earnedCredits : earn + unplaced.earned,
      cgpa: isNum(overall.cgpa) ? overall.cgpa : null
    };
    return {
      totals,
      prior, semesters, history, upcoming: semesters.filter(s => s.status === 'planned'),
      progression, unplaced, retakes, letters, overall, reconciles, hasAnyRecord,
      notCounted: {
        replaced: countedRows.filter(s => s === 'replaced').length,
        excluded: countedRows.filter(s => s === 'excluded').length,
        noGrade: countedRows.filter(s => s === 'no-grade').length,
        invalid: countedRows.filter(s => s === 'invalid').length
      },
      options: OPTIONS
    };
  }

  /* ---------- comparing two of the student's own periods ---------- */

  // A period is 'prior' (the previous record), 's:<number>' (a recorded semester) or 'now' (the whole record today).
  function periodsAvailable(h) {
    const out = [];
    if (h.prior && h.prior.usable) out.push({ id: 'prior', label: 'Previous record you entered' });
    h.history.forEach(s => out.push({ id: 's:' + s.number, label: s.label + (s.status === 'partial' ? ' (some grades missing)' : '') }));
    // offered only when it is a different period from the ones above: with no previous record and nothing outside the semesters it equals the last semester
    if (isNum(h.overall.cgpa) && h.hasAnyRecord && ((h.prior && h.prior.usable) || h.unplaced.counted > 0)) out.push({ id: 'now', label: 'All records today' });
    return out;
  }

  function periodData(h, id) {
    if (id === 'prior') {
      if (!(h.prior && h.prior.usable)) return null;
      return { id, label: 'Previous record', kind: 'prior', cgpaAfter: h.prior.cgpa, gpa: null, attempted: h.prior.credits, earned: h.prior.credits,
        graded: null, planned: null, gradeCounts: null, status: 'entered' };
    }
    if (id === 'now') {
      if (!isNum(h.overall.cgpa)) return null;
      return { id, label: 'All records today', kind: 'now', cgpaAfter: h.overall.cgpa, gpa: null, attempted: null, earned: h.overall.earnedCredits,
        graded: null, planned: null, gradeCounts: null, status: 'recorded' };
    }
    const m = /^s:(\d+)$/.exec(String(id));
    if (!m) return null;
    const s = h.history.find(x => x.number === +m[1]);
    if (!s) return null;
    return { id, label: s.label, kind: 'semester', number: s.number, cgpaAfter: s.cumulative.cgpa, gpa: s.gpa, attempted: s.attempted, earned: s.earned,
      graded: s.counted, planned: s.plannedCreditsComplete ? s.plannedCredits : null, gradeCounts: s.gradeCounts, status: s.status, missing: s.missing };
  }

  function metric(id, label, unit, a, b, digits) {
    const have = isNum(a) && isNum(b);
    let delta = null, word = 'not comparable';
    if (have) {
      if (digits === 2) { const c = cents(b, a); delta = c / 100; word = c > 0 ? 'higher' : c < 0 ? 'lower' : 'the same'; }
      else { const d = round1(b) - round1(a); delta = Math.round(d * 10) / 10; word = d > 0 ? 'higher' : d < 0 ? 'lower' : 'the same'; }
    }
    return { id, label, unit, a: isNum(a) ? a : null, b: isNum(b) ? b : null, delta, word, digits };
  }

  // Compares period A with period B (B is the later or "current" one). Never compares with anyone else.
  function compare(h, aId, bId) {
    const A = periodData(h, aId), B = periodData(h, bId);
    if (!A || !B) return { ok: false, reason: 'Choose two periods from your own records.' };
    if (aId === bId) return { ok: false, reason: 'Choose two different periods.' };
    const metrics = [metric('cgpa', 'CGPA after the period', '', A.cgpaAfter, B.cgpaAfter, 2)];
    if (A.kind === 'semester' && B.kind === 'semester') {
      metrics.push(metric('gpa', 'Semester GPA', '', A.gpa, B.gpa, 2));
      metrics.push(metric('attempted', 'Credits attempted', 'credits', A.attempted, B.attempted, 1));
      metrics.push(metric('earned', 'Credits earned', 'credits', A.earned, B.earned, 1));
      metrics.push(metric('graded', 'Courses with a grade', 'courses', A.graded, B.graded, 1));
      metrics.push(metric('planned', 'Credits listed in the roadmap', 'credits', A.planned, B.planned, 1));
    } else if (isNum(A.earned) && isNum(B.earned)) {
      metrics.push(metric('earned', 'Credits earned (running total)', 'credits', A.earned, B.earned, 1));
    }
    const caveats = [];
    [A, B].forEach(p => { if (p.status === 'partial') caveats.push(p.label + ' has ' + plural(p.missing.length, 'course') + ' without a grade, so its figures use graded courses only.'); });
    [A, B].forEach(p => { if (p.kind === 'semester' && p.graded < OPTIONS.minGradedForSemesterGpa) caveats.push(p.label + ' has only ' + plural(p.graded, 'graded course') + ', so its GPA rests on very little.'); });
    if (A.kind === 'semester' && B.kind === 'semester' && (A.status !== 'recorded' || B.status !== 'recorded')) {
      const g = metrics.find(m => m.id === 'earned'), t = metrics.find(m => m.id === 'attempted');
      if (g) g.incompleteNote = true; if (t) t.incompleteNote = true;
    }
    let gradeRows = null;
    if (A.gradeCounts && B.gradeCounts) {
      gradeRows = h.letters.filter(l => A.gradeCounts[l] || B.gradeCounts[l]).map(l => ({ letter: l, a: A.gradeCounts[l] || 0, b: B.gradeCounts[l] || 0 }));
    }
    return { ok: true, a: A, b: B, metrics, caveats, gradeRows };
  }

  // The default pair: the latest recorded semester against the one before it; with only one, against the previous record.
  function defaultPair(h) {
    const hs = h.history;
    if (hs.length >= 2) return { a: 's:' + hs[hs.length - 2].number, b: 's:' + hs[hs.length - 1].number };
    if (hs.length === 1 && h.prior && h.prior.usable) return { a: 'prior', b: 's:' + hs[0].number };
    return null;
  }

  /* ---------- observations ---------- */

  const dirWord = c => (c > 0 ? 'higher than' : c < 0 ? 'lower than' : 'the same as');
  const changeWord = c => (c > 0 ? 'higher by ' + (c / 100).toFixed(2) : c < 0 ? 'lower by ' + (Math.abs(c) / 100).toFixed(2) : 'unchanged');

  function codesList(rows, max) {
    const codes = rows.map(r => r.code);
    return codes.length > max ? codes.slice(0, max).join(', ') + ' and ' + (codes.length - max) + ' more' : codes.join(', ');
  }

  // Each observation says what it is about (period), what it rests on (basis), and what it leaves out (caveat).
  // Wording rule: describe the recorded numbers; never say why they changed, never judge the student.
  function buildObservations(h) {
    const out = [];
    const O = OPTIONS;
    const hs = h.history;
    const add = o => out.push(Object.assign({ caveat: '' }, o));
    const partialNote = s => s.status === 'partial' ? s.label + ' has ' + plural(s.missing.length, 'course') + ' without a grade so far, so it uses graded courses only.' : '';

    if (!h.hasAnyRecord) return out;

    // 1. CGPA after the latest recorded semester versus after the one before
    if (hs.length >= 2) {
      const L = hs[hs.length - 1], P = hs[hs.length - 2];
      if (isNum(L.cumulative.cgpa) && isNum(P.cumulative.cgpa)) {
        const c = cents(L.cumulative.cgpa, P.cumulative.cgpa);
        add({
          id: 'cgpa-change', kind: 'comparison', period: P.label + ' and ' + L.label,
          text: 'Your CGPA after ' + L.label + ' is ' + fmt2(L.cumulative.cgpa) + ', ' + dirWord(c) + ' the ' + fmt2(P.cumulative.cgpa) + ' after ' + P.label + (c === 0 ? '.' : ' (' + (c > 0 ? '+' : '\u2212') + (Math.abs(c) / 100).toFixed(2) + ').'),
          caveat: partialNote(L),
          basis: { semesters: [P.number, L.number], courses: P.counted + L.counted, source: 'Course History rows placed in these semesters, plus everything recorded before them' }
        });
      }
    } else if (hs.length === 1) {
      add({
        id: 'need-second-semester', kind: 'note', period: hs[0].label,
        text: 'Only ' + hs[0].label + ' has recorded grades so far. Comparisons between semesters appear once a second semester has grades.',
        basis: { semesters: [hs[0].number], courses: hs[0].counted, source: 'Course History and Degree Roadmap' }
      });
    }

    // 2. semester GPA versus the previous recorded semester
    if (hs.length >= 2) {
      const L = hs[hs.length - 1], P = hs[hs.length - 2];
      if (L.counted >= O.minGradedForSemesterGpa && P.counted >= O.minGradedForSemesterGpa && isNum(L.gpa) && isNum(P.gpa)) {
        const c = cents(L.gpa, P.gpa);
        add({
          id: 'semester-gpa', kind: 'comparison', period: P.label + ' and ' + L.label,
          text: 'Your ' + L.label + ' GPA is ' + fmt2(L.gpa) + ' across ' + plural(L.counted, 'graded course') + ', ' + dirWord(c) + ' your ' + P.label + ' GPA of ' + fmt2(P.gpa) + ' across ' + plural(P.counted, 'graded course') + '.',
          caveat: [partialNote(L), partialNote(P)].filter(Boolean).join(' '),
          basis: { semesters: [P.number, L.number], courses: P.counted + L.counted, source: 'Graded Course History rows in each semester' }
        });
      }
    }

    // 3. credits earned, only when both semesters are fully graded (otherwise the totals are not comparable)
    if (hs.length >= 2) {
      const L = hs[hs.length - 1], P = hs[hs.length - 2];
      if (L.status === 'recorded' && P.status === 'recorded') {
        const d = round1(L.earned) - round1(P.earned);
        const more = d > 0 ? 'more than' : d < 0 ? 'fewer than' : 'the same as';
        const tail = L.attempted !== L.earned ? ' (' + fmtCr(L.attempted) + ' attempted)' : '';
        add({
          id: 'credits-earned', kind: 'comparison', period: P.label + ' and ' + L.label,
          text: 'You earned ' + fmtCr(L.earned) + ' credits in ' + L.label + tail + ', ' + (d === 0 ? 'the same as' : more) + ' the ' + fmtCr(P.earned) + ' credits earned in ' + P.label + '.',
          basis: { semesters: [P.number, L.number], courses: P.counted + L.counted, source: 'Credits of graded courses with a pass grade' }
        });
      } else if (hs.length >= 2) {
        add({
          id: 'credits-not-compared', kind: 'note', period: P.label + ' and ' + L.label,
          text: 'Credits earned are not compared between ' + P.label + ' and ' + L.label + ': ' + (L.status !== 'recorded' ? L.label : P.label) + ' still has courses without a grade.',
          basis: { semesters: [P.number, L.number], courses: L.missing.length + P.missing.length, source: 'Courses listed in the roadmap without a grade' }
        });
      }
    }

    // 4. spread of recorded grades in the latest recorded semester
    const latest = hs[hs.length - 1];
    if (latest && latest.counted >= O.minGradedForSpread) {
      const graded = latest.rows.filter(r => r.state === 'counted');
      const order = h.letters;
      const idx = r => order.indexOf(r.grade);
      const sorted = graded.slice().sort((x, y) => idx(x) - idx(y));
      const top = sorted[0], low = sorted[sorted.length - 1];
      if (top.grade !== low.grade) {
        add({
          id: 'grade-spread', kind: 'fact', period: latest.label,
          text: 'Your recorded grades in ' + latest.label + ' vary across courses: from ' + low.grade + ' (' + low.code + ') to ' + top.grade + ' (' + top.code + '), across ' + plural(latest.counted, 'graded course') + '.',
          caveat: partialNote(latest),
          basis: { semesters: [latest.number], courses: latest.counted, source: codesList(graded, 6) }
        });
      } else {
        add({
          id: 'grade-spread', kind: 'fact', period: latest.label,
          text: 'All ' + latest.counted + ' recorded grades in ' + latest.label + ' are ' + top.grade + '.',
          caveat: partialNote(latest),
          basis: { semesters: [latest.number], courses: latest.counted, source: codesList(graded, 6) }
        });
      }
    }

    // 5. change across several recorded semesters
    if (hs.length >= O.minSemestersForSpan) {
      const first = hs[0], last = hs[hs.length - 1];
      if (isNum(first.cumulative.cgpa) && isNum(last.cumulative.cgpa)) {
        const c = cents(last.cumulative.cgpa, first.cumulative.cgpa);
        add({
          id: 'cgpa-span', kind: 'comparison', period: first.label + ' to ' + last.label,
          text: 'Across ' + plural(hs.length, 'recorded semester') + ' (' + first.label + ' to ' + last.label + '), your CGPA moved from ' + fmt2(first.cumulative.cgpa) + ' to ' + fmt2(last.cumulative.cgpa) + (c === 0 ? ': unchanged.' : ', ' + changeWord(c) + '.'),
          caveat: partialNote(last),
          basis: { semesters: hs.map(s => s.number), courses: hs.reduce((a, s) => a + s.counted, 0), source: 'The CGPA progression chart and table' }
        });
      }
    }

    // 6. recent CGPA versus the previous CGPA the student entered
    if (h.prior && h.prior.usable && isNum(h.overall.cgpa) && (hs.length + (h.unplaced.counted ? 1 : 0)) > 0) {
      const c = cents(h.overall.cgpa, h.prior.cgpa);
      add({
        id: 'prior-vs-now', kind: 'comparison', period: 'Previous record and all records today',
        text: 'Your CGPA today is ' + fmt2(h.overall.cgpa) + ', ' + dirWord(c) + ' the previous CGPA of ' + fmt2(h.prior.cgpa) + ' you entered for ' + fmtCr(h.prior.credits) + ' credits.',
        caveat: 'The previous figure is the number you entered. Gradacus has not checked it against an official record.',
        basis: { semesters: hs.map(s => s.number), courses: hs.reduce((a, s) => a + s.counted, 0) + h.unplaced.counted, source: 'Previous CGPA and credits, and every counted Course History row' }
      });
    }

    // 7. roadmap credits versus recorded credits, latest recorded semester
    if (latest && latest.plannedCredits !== null && latest.plannedCreditsComplete) {
      const tail = latest.status === 'partial' ? ' ' + plural(latest.missing.length, 'course') + ' ' + (latest.missing.length === 1 ? 'has' : 'have') + ' no grade yet.' : '';
      add({
        id: 'planned-vs-recorded', kind: 'fact', period: latest.label,
        text: 'The roadmap lists ' + fmtCr(latest.plannedCredits) + ' credits for ' + latest.label + '. Your records show ' + fmtCr(latest.earned) + ' credits earned there so far.' + tail,
        caveat: 'Roadmap credits come from the curriculum data. Recorded credits are the numbers in your Course History.',
        basis: { semesters: [latest.number], courses: latest.placedCount, source: 'Degree Roadmap and Course History' }
      });
    }

    // 8. retakes: the one recorded kind of change to a record
    if (h.retakes.length) {
      const shown = h.retakes.slice(0, O.maxRetakesListed);
      const parts = shown.map(r => r.code + ': earlier attempt ' + (r.earlier.grade || 'no grade') + ', retake ' + (r.retake.grade || 'no grade yet'));
      add({
        id: 'retakes', kind: 'fact', period: 'Retaken courses',
        text: plural(h.retakes.length, 'course') + ' ' + (h.retakes.length === 1 ? 'has' : 'have') + ' been retaken. ' + parts.join('; ') + (h.retakes.length > shown.length ? '; and ' + (h.retakes.length - shown.length) + ' more.' : '.') + ' The earlier attempt is kept in your Course History but does not count toward the CGPA.',
        basis: { semesters: [], courses: h.retakes.length, source: 'Course History rows marked as retakes' }
      });
    }

    // 9. things the numbers leave out
    if (h.unplaced.counted > 0) {
      add({
        id: 'not-placed', kind: 'note', period: 'Courses not in a semester',
        text: plural(h.unplaced.counted, 'graded course') + ' ' + (h.unplaced.counted === 1 ? 'is' : 'are') + ' not listed in any roadmap semester (' + codesList(h.unplaced.rows.filter(r => r.state === 'counted'), 6) + '). ' + (h.unplaced.counted === 1 ? 'It counts' : 'They count') + ' in your CGPA but not in the semester rows.',
        basis: { semesters: [], courses: h.unplaced.counted, source: 'Course History rows that match no roadmap semester' }
      });
    }
    h.semesters.filter(s => s.status === 'partial').forEach(s => add({
      id: 'partial-' + s.number, kind: 'note', period: s.label,
      text: s.label + ' has ' + plural(s.missing.length, 'course') + ' without a grade (' + s.missing.join(', ') + '). Its figures use ' + plural(s.counted, 'graded course') + ' for now.',
      basis: { semesters: [s.number], courses: s.counted, source: 'Courses listed in the roadmap without a graded Course History row' }
    }));
    const bad = h.notCounted.invalid;
    if (bad > 0) add({
      id: 'invalid-values', kind: 'note', period: 'Course History',
      text: plural(bad, 'course') + ' ' + (bad === 1 ? 'has' : 'have') + ' a grade or credit value that cannot be used, so ' + (bad === 1 ? 'it is' : 'they are') + ' left out of every figure here. The CGPA tab lists which.',
      basis: { semesters: [], courses: bad, source: 'Course History rows with an unusable value' }
    });
    if (!h.reconciles) add({
      id: 'not-reconciled', kind: 'note', period: 'All records',
      text: 'The semester figures could not be matched exactly to your overall CGPA, so treat the rebuilt progression as approximate.',
      basis: { semesters: [], courses: 0, source: 'Comparison of the rebuilt total with the CGPA tab' }
    });
    return out;
  }

  root.GradacusInsights = { OPTIONS, buildHistory, periodsAvailable, periodData, compare, defaultPair, buildObservations, fmt2, fmtCr };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GradacusInsights;
})(typeof globalThis !== 'undefined' ? globalThis : this);
