/* ======================================================================
   Gradacus: academic insights, HTML builders (Cycle 11).

   Turns the model from insights-core.js into HTML strings. No DOM access, no storage, no calculation: every figure
   shown here was already worked out in the model, so the screen cannot disagree with the tests.

   Reading without colour: every chart series differs by line style AND marker shape AND a text label, the credit bars
   differ by fill AND outline AND a word, and every chart has a table with the same numbers beside it.
   ====================================================================== */
(function (root) {
  'use strict';

  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f2 = n => n.toFixed(2);   // same as the CGPA tab
  const f1 = n => String(Math.round(n * 10) / 10);
  const num = n => (typeof n === 'number' && Number.isFinite(n));
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
  const dash = '<span class="ins-na" aria-label="not available">\u2014</span>';
  const cell = (label, html, cls) => '<td data-label="' + esc(label) + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + html + '</td>';

  const STATUS_WORD = { recorded: 'All courses graded', partial: 'Some grades missing' };

  /* ---------- empty states ---------- */

  function emptyNoRecords() {
    return '<div class="ins-empty"><p><b>Nothing to look back on yet.</b></p>' +
      '<p>Add grades in Course History above, and list those courses in a semester of your Degree Roadmap. Your history builds here from those records.</p></div>';
  }
  function emptyNoSemesters(h) {
    return '<div class="ins-empty"><p><b>Your grades are recorded, but not yet tied to a semester.</b></p>' +
      '<p>Course History does not store when a course was taken. Gradacus finds the semester from your Degree Roadmap, and no roadmap semester lists ' +
      (h.unplaced.counted === 1 ? 'the graded course' : 'the ' + h.unplaced.counted + ' graded courses') + ' yet. Your CGPA of <b>' +
      (num(h.totals.cgpa) ? f2(h.totals.cgpa) : '\u2014') + '</b> is unchanged. List the courses in the semester you took them to see them here.</p></div>';
  }

  /* ---------- observations ---------- */

  function observations(list) {
    if (!list.length) return '';
    return '<ul class="ins-obs">' + list.map(o => {
      const meta = [];
      meta.push('Period: ' + esc(o.period));
      if (o.basis && o.basis.courses) meta.push('Based on ' + plural(o.basis.courses, 'course'));
      return '<li data-obs="' + esc(o.id) + '" class="ins-obs-' + esc(o.kind) + '"><p class="ins-obs-text">' + esc(o.text) + '</p>' +
        (o.caveat ? '<p class="ins-obs-caveat">' + esc(o.caveat) + '</p>' : '') +
        '<p class="ins-obs-basis">' + meta.join(' \u00b7 ') + (o.basis && o.basis.source ? ' \u00b7 From: ' + esc(o.basis.source) : '') + '</p></li>';
    }).join('') + '</ul>';
  }

  /* ---------- history table ---------- */

  function historyTable(h) {
    const rows = [];
    if (h.prior.usable) {
      rows.push('<tr class="ins-row-prior"><th scope="row" data-label="Period">Previous record <small>(entered by you)</small></th>' +
        cell('Graded courses', dash) + cell('Credits attempted', f1(h.prior.credits)) + cell('Credits earned', f1(h.prior.credits)) +
        cell('Semester GPA', dash) + cell('CGPA after', f2(h.prior.cgpa), 'ins-strong') + '</tr>');
    }
    h.history.forEach(s => {
      rows.push('<tr data-sem="' + s.number + '"><th scope="row" data-label="Period">' + esc(s.label) +
        (STATUS_WORD[s.status] && s.status === 'partial' ? ' <small class="ins-flag">' + STATUS_WORD.partial + '</small>' : '') + '</th>' +
        cell('Graded courses', String(s.counted)) + cell('Credits attempted', f1(s.attempted)) + cell('Credits earned', f1(s.earned)) +
        cell('Semester GPA', num(s.gpa) ? f2(s.gpa) : dash) + cell('CGPA after', num(s.cumulative.cgpa) ? f2(s.cumulative.cgpa) : dash, 'ins-strong') + '</tr>');
    });
    if (h.unplaced.counted > 0) {
      rows.push('<tr class="ins-row-unplaced"><th scope="row" data-label="Period">Not in a roadmap semester</th>' +
        cell('Graded courses', String(h.unplaced.counted)) + cell('Credits attempted', f1(h.unplaced.attempted)) + cell('Credits earned', f1(h.unplaced.earned)) +
        cell('Semester GPA', num(h.unplaced.gpa) ? f2(h.unplaced.gpa) : dash) + cell('CGPA after', dash, 'ins-strong') + '</tr>');
    }
    const t = h.totals;
    const foot = '<tfoot><tr><th scope="row" data-label="Period">All records today</th>' + cell('Graded courses', String(t.counted)) + cell('Credits attempted', f1(t.attempted)) +
      cell('Credits earned', f1(t.earned)) + cell('Semester GPA', dash) + cell('CGPA after', num(t.cgpa) ? f2(t.cgpa) : dash, 'ins-strong') + '</tr></tfoot>';
    return '<div class="ins-scroll"><table class="ins-table ins-stack" id="insHistoryTable"><caption class="sr-only">Recorded semesters: courses graded, credits, semester GPA and cumulative CGPA after each</caption>' +
      '<thead><tr><th scope="col">Period</th><th scope="col">Graded courses</th><th scope="col">Credits attempted</th><th scope="col">Credits earned</th><th scope="col">Semester GPA</th><th scope="col">CGPA after</th></tr></thead>' +
      '<tbody>' + rows.join('') + '</tbody>' + foot + '</table></div>';
  }

  /* ---------- course grades by semester ---------- */

  const ROW_NOTE = {
    counted: '', replaced: 'Earlier attempt, replaced by a retake. Not counted.', excluded: 'Switched off in Course History. Not counted.',
    'no-grade': 'No grade yet.', invalid: 'Grade or credits cannot be used. Not counted.'
  };
  function courseLists(h) {
    return h.history.map((s, i) => {
      const body = s.rows.map(r => '<tr><th scope="row" data-label="Course">' + esc(r.code) + '</th>' + cell('Credits', esc(r.credits === '' || r.credits == null ? '\u2014' : r.credits)) +
        cell('Grade', r.grade ? esc(r.grade) : dash) + cell('Note', esc(ROW_NOTE[r.state] || '')) + '</tr>').join('');
      const miss = s.missing.length ? '<p class="ins-missing">Listed in the roadmap without a grade: ' + esc(s.missing.join(', ')) + '.</p>' : '';
      return '<details class="ins-course-group"' + (i === h.history.length - 1 ? ' open' : '') + '><summary>' + esc(s.label) +
        ' <small>' + plural(s.counted, 'graded course') + (num(s.gpa) ? ' \u00b7 GPA ' + f2(s.gpa) : '') + '</small></summary>' +
        '<div class="ins-scroll"><table class="ins-table ins-stack"><caption class="sr-only">Courses recorded in ' + esc(s.label) + '</caption><thead><tr><th scope="col">Course</th><th scope="col">Credits</th><th scope="col">Grade</th><th scope="col">Note</th></tr></thead><tbody>' + body + '</tbody></table></div>' + miss + '</details>';
    }).join('');
  }

  /* ---------- CGPA progression chart ---------- */

  function yScale(vals) {
    const lo0 = Math.min.apply(null, vals), hi0 = Math.max.apply(null, vals);
    let lo = Math.max(0, Math.floor((lo0 - 0.25) * 2) / 2), hi = Math.min(4, Math.ceil((hi0 + 0.25) * 2) / 2);
    if (hi - lo < 1) { if (hi < 4) hi = Math.min(4, lo + 1); else lo = Math.max(0, hi - 1); }
    const ticks = []; for (let v = lo; v <= hi + 1e-9; v += 0.5) ticks.push(Math.round(v * 10) / 10);
    return { lo, hi, ticks };
  }

  function progressionChart(h) {
    const pts = h.progression.filter(p => num(p.cgpa));
    if (pts.length < 2) {
      return '<p class="ins-chart-empty">The CGPA chart appears once there are two points to connect: a previous record and a semester, or two recorded semesters.</p>';
    }
    const vals = [];
    pts.forEach(p => { vals.push(p.cgpa); if (num(p.semesterGpa)) vals.push(p.semesterGpa); });
    const sc = yScale(vals);
    const step = Math.max(64, Math.min(104, Math.floor(620 / pts.length))), padL = 46, padR = 14, padT = 26, padB = 50, H = 250;   // roomy for a few points, 64 px each when there are many (then it scrolls)
    const W = padL + padR + step * pts.length, plotH = H - padT - padB;
    const x = i => padL + step * (i + 0.5);
    const y = v => padT + plotH * (1 - (v - sc.lo) / (sc.hi - sc.lo));
    const grid = sc.ticks.map(t => '<line class="ins-grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(t).toFixed(1) + '" y2="' + y(t).toFixed(1) + '"/>' +
      '<text class="ins-tick" x="' + (padL - 8) + '" y="' + (y(t) + 4).toFixed(1) + '" text-anchor="end">' + t.toFixed(1) + '</text>').join('');
    const cg = pts.map((p, i) => [x(i), y(p.cgpa)]);
    const line = '<polyline class="ins-line ins-line-cgpa" fill="none" points="' + cg.map(c => c[0].toFixed(1) + ',' + c[1].toFixed(1)).join(' ') + '"/>';
    const gp = pts.map((p, i) => num(p.semesterGpa) ? [x(i), y(p.semesterGpa), i] : null).filter(Boolean);
    const gline = gp.length > 1 ? '<polyline class="ins-line ins-line-gpa" fill="none" points="' + gp.map(c => c[0].toFixed(1) + ',' + c[1].toFixed(1)).join(' ') + '"/>' : '';
    const gmarks = gp.map(c => {
      const hollow = pts[c[2]].partial ? ' ins-hollow' : '', r = 5;
      return '<rect class="ins-mk ins-mk-gpa' + hollow + '" x="' + (c[0] - r).toFixed(1) + '" y="' + (c[1] - r).toFixed(1) + '" width="' + (r * 2) + '" height="' + (r * 2) + '"/>';
    }).join('');
    const cmarks = pts.map((p, i) => '<circle class="ins-mk ins-mk-cgpa' + (p.partial ? ' ins-hollow' : '') + '" cx="' + cg[i][0].toFixed(1) + '" cy="' + cg[i][1].toFixed(1) + '" r="5.5"/>' +
      '<text class="ins-val" x="' + cg[i][0].toFixed(1) + '" y="' + (cg[i][1] + (num(p.semesterGpa) && p.semesterGpa >= p.cgpa ? 22 : -11)).toFixed(1) + '" text-anchor="middle">' + f2(p.cgpa) + '</text>').join('');   // label goes on the side away from that semester's GPA marker
    const xl = pts.map((p, i) => '<text class="ins-xl" x="' + x(i).toFixed(1) + '" y="' + (H - padB + 20) + '" text-anchor="middle">' + esc(p.short) + (p.partial ? '*' : '') + '</text>').join('');
    const axisT = '<text class="ins-axis-title" x="' + padL + '" y="14">CGPA (4.0 scale)</text><text class="ins-axis-title" x="' + (padL + (W - padL - padR) / 2) + '" y="' + (H - 6) + '" text-anchor="middle">Semester (Prev = previous record you entered)</text>';
    const desc = pts.map(p => p.label + ': CGPA ' + f2(p.cgpa) + (num(p.semesterGpa) ? ', that semester\u2019s GPA ' + f2(p.semesterGpa) : '') + (p.partial ? ' (some grades missing)' : '')).join('. ') + '.';
    const svg = '<svg class="ins-svg" role="img" aria-labelledby="insChartT insChartD" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" focusable="false">' +
      '<title id="insChartT">CGPA after each recorded semester</title><desc id="insChartD">' + esc(desc) + '</desc>' + grid + line + gline + gmarks + cmarks + xl + axisT + '</svg>';
    const legend = '<ul class="ins-legend" aria-label="Chart key">' +
      '<li><svg viewBox="0 0 34 14" width="34" height="14" aria-hidden="true"><line class="ins-line ins-line-cgpa" x1="1" x2="33" y1="7" y2="7"/><circle class="ins-mk ins-mk-cgpa" cx="17" cy="7" r="4.5"/></svg> Solid line, circle: CGPA after each semester (everything up to then)</li>' +
      '<li><svg viewBox="0 0 34 14" width="34" height="14" aria-hidden="true"><line class="ins-line ins-line-gpa" x1="1" x2="33" y1="7" y2="7"/><rect class="ins-mk ins-mk-gpa" x="12" y="2" width="10" height="10"/></svg> Dashed line, square: GPA of that semester alone</li>' +
      (pts.some(p => p.partial) ? '<li><svg viewBox="0 0 34 14" width="34" height="14" aria-hidden="true"><circle class="ins-mk ins-mk-cgpa ins-hollow" cx="17" cy="7" r="4.5"/></svg> Open marker, * after the label: some courses in that semester have no grade yet</li>' : '') +
      '</ul>';
    const note = sc.lo > 0 ? ' The vertical scale runs from ' + sc.lo.toFixed(1) + ' to ' + sc.hi.toFixed(1) + ', not from zero, so small changes look larger than they are.' : ' The vertical scale runs from ' + sc.lo.toFixed(1) + ' to ' + sc.hi.toFixed(1) + '.';
    return '<figure class="ins-figure"><div class="ins-scroll ins-chart-scroll" role="region" aria-label="CGPA chart, scrolls sideways on small screens" tabindex="0">' + svg + '</div>' + legend +
      '<figcaption>Rebuilt from your current grades and roadmap placements.' + esc(note) + ' The same numbers are in the table above.</figcaption><p class="ins-scroll-hint">Scroll the chart sideways to see every semester.</p></figure>';
  }

  /* ---------- credits: earned, attempted and listed in the roadmap ---------- */

  function creditBars(h) {
    const rows = h.history;
    if (!rows.length) return '';
    const max = Math.max.apply(null, rows.map(s => Math.max(s.earned, s.attempted, s.plannedCredits || 0)).concat([1]));
    const w = v => Math.max(0, Math.min(100, Math.round(v / max * 100)));
    const bar = (cls, label, value, text) => '<div class="ins-bar ' + cls + '"><span class="ins-bar-l">' + label + '</span><span class="ins-bar-t"><i style="width:' + w(value) + '%"></i></span><span class="ins-bar-n">' + text + '</span></div>';
    const list = rows.map(s => '<li><b>' + esc(s.label) + '</b>' + (s.status === 'partial' ? ' <small class="ins-flag">Some grades missing</small>' : '') +
      bar('ins-bar-earned', 'Earned', s.earned, f1(s.earned) + ' credits') +
      (s.plannedCredits !== null ? bar('ins-bar-roadmap', 'Roadmap', s.plannedCredits, f1(s.plannedCredits) + ' credits' + (s.plannedCreditsComplete ? '' : ' (some courses have no credit data)')) : '') + '</li>').join('');
    const next = h.upcoming.filter(s => s.placedCount > 0).map(s => '<li class="ins-planned"><b>' + esc(s.label) + '</b> <span class="ins-tag">Planned, not a record</span> ' +
      (s.plannedCredits !== null ? f1(s.plannedCredits) + ' credits listed in the roadmap' : plural(s.placedCount, 'course') + ' listed') + '. No grades recorded yet.</li>').join('');
    return '<ul class="ins-credit-list">' + list + '</ul>' +
      '<p class="ins-key"><span class="ins-sw ins-sw-solid"></span> Solid bar: credits you earned (a pass grade), from your records. <span class="ins-sw ins-sw-hatch"></span> Hatched bar with outline: credits the roadmap lists for that semester, from the curriculum data.</p>' +
      (next ? '<h4 class="ins-sub">Planned semesters</h4><ul class="ins-planned-list">' + next + '</ul>' : '');
  }

  /* ---------- grade distribution across semesters ---------- */

  function distribution(h) {
    if (!h.letters.length || !h.history.length) return '';
    const cols = h.history.map(s => ({ head: s.label.replace('Semester ', 'Sem '), counts: s.gradeCounts, title: s.label }));
    if (h.unplaced.counted > 0) cols.push({ head: 'No semester', counts: h.unplaced.gradeCounts, title: 'Courses not in a roadmap semester' });
    const body = h.letters.map(l => {
      let total = 0;
      const cells = cols.map(c => { const n = c.counts[l] || 0; total += n; return '<td class="' + (n ? '' : 'ins-zero') + '" data-label="' + esc(c.title) + '">' + n + '</td>'; }).join('');
      return '<tr><th scope="row" data-label="Grade">' + esc(l) + '</th>' + cells + '<td class="ins-strong" data-label="Total">' + total + '</td></tr>';
    }).join('');
    return '<div class="ins-scroll" role="region" aria-label="Grade distribution table, scrolls sideways on small screens" tabindex="0"><table class="ins-table ins-matrix"><caption class="sr-only">Number of graded courses with each grade, by semester</caption>' +
      '<thead><tr><th scope="col">Grade</th>' + cols.map(c => '<th scope="col" title="' + esc(c.title) + '">' + esc(c.head) + '</th>').join('') + '<th scope="col">Total</th></tr></thead><tbody>' + body + '</tbody></table></div>';
  }

  /* ---------- comparing two of your own periods ---------- */

  function fmtMetric(m, v) { return v === null ? dash : (m.digits === 2 ? f2(v) : f1(v)) + (m.unit ? ' <small>' + esc(m.unit) + '</small>' : ''); }
  function deltaText(m) {
    if (m.delta === null) return '<span class="ins-na">Not comparable</span>';
    const mag = m.digits === 2 ? f2(Math.abs(m.delta)) : f1(Math.abs(m.delta));
    if (m.word === 'the same') return '<span aria-hidden="true">=</span> the same';
    return '<span aria-hidden="true">' + (m.delta > 0 ? '\u25b2' : '\u25bc') + '</span> ' + m.word + ' by ' + mag + (m.incompleteNote ? ' <small>(a semester is not fully graded)</small>' : '');
  }
  function compareBlock(h, c, ui, periods) {
    if (periods.length < 2) return '<p class="ins-chart-empty">Comparing needs two periods in your records, for example two semesters with grades, or a previous record and a semester.</p>';
    const opt = sel => periods.map(p => '<option value="' + esc(p.id) + '"' + (p.id === sel ? ' selected' : '') + '>' + esc(p.label) + '</option>').join('');
    const controls = '<div class="ins-cmp-controls"><div class="field"><label for="insCmpA">Earlier period</label><select id="insCmpA" data-ins="a">' + opt(ui.a) + '</select></div>' +
      '<div class="field"><label for="insCmpB">Later period</label><select id="insCmpB" data-ins="b">' + opt(ui.b) + '</select></div></div>';
    if (!c || !c.ok) return controls + '<p class="ins-chart-empty" role="status">' + esc(c ? c.reason : 'Choose two periods.') + '</p>';
    const rows = c.metrics.map(m => '<tr><th scope="row" data-label="Measure">' + esc(m.label) + '</th>' + cell(c.a.label, fmtMetric(m, m.a)) + cell(c.b.label, fmtMetric(m, m.b)) + cell('Later compared with earlier', deltaText(m)) + '</tr>').join('');
    const grades = c.gradeRows && c.gradeRows.length ? '<h4 class="ins-sub">Grades in each period</h4><div class="ins-scroll"><table class="ins-table ins-stack"><caption class="sr-only">Number of graded courses per grade in the two periods</caption><thead><tr><th scope="col">Grade</th><th scope="col">' + esc(c.a.label) + '</th><th scope="col">' + esc(c.b.label) + '</th></tr></thead><tbody>' +
      c.gradeRows.map(g => '<tr><th scope="row" data-label="Grade">' + esc(g.letter) + '</th>' + cell(c.a.label, String(g.a)) + cell(c.b.label, String(g.b)) + '</tr>').join('') + '</tbody></table></div>' : '';
    const cav = c.caveats.length ? '<ul class="ins-caveats">' + c.caveats.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '';
    return controls + '<div class="ins-scroll" role="status" aria-live="polite"><table class="ins-table ins-stack" id="insCompareTable"><caption class="sr-only">' + esc(c.a.label) + ' compared with ' + esc(c.b.label) + '</caption><thead><tr><th scope="col">Measure</th><th scope="col">' + esc(c.a.label) + '</th><th scope="col">' + esc(c.b.label) + '</th><th scope="col">Later compared with earlier</th></tr></thead><tbody>' + rows + '</tbody></table></div>' + cav + grades;
  }

  /* ---------- recorded changes ---------- */

  function changes(h) {
    const list = h.retakes.length ? '<ul class="ins-changes">' + h.retakes.map(r => '<li><b>' + esc(r.code) + '</b>: earlier attempt ' + esc(r.earlier.grade || 'no grade') + ', retake ' + esc(r.retake.grade || 'no grade yet') +
      (r.semester ? ' <small>(' + esc('Semester ' + r.semester) + ')</small>' : '') + '</li>').join('') + '</ul>' : '<p class="ins-muted">No retaken courses are recorded.</p>';
    return list + '<p class="ins-muted">Gradacus keeps no edit history. If you correct a grade, the old grade is not kept, so only retakes appear here as changes.</p>';
  }

  /* ---------- the whole section body ---------- */

  const METHOD = '<ul>' +
    '<li><b>Same rules as your CGPA.</b> Only courses that are switched on, have a recognised grade and usable credits count. A retake replaces the attempt before it. Credits count as earned for any grade above F.</li>' +
    '<li><b>Which semester.</b> Course History has no dates. A course belongs to the lowest-numbered roadmap semester that lists its code. Courses no semester lists are shown on their own row and still count in your CGPA.</li>' +
    '<li><b>CGPA after a semester.</b> Your previous record first, then each recorded semester in order. It is rebuilt from today\u2019s grades, not from saved snapshots, so correcting a grade or moving a course also changes every later row.</li>' +
    '<li><b>Semester GPA.</b> Grade points times credits, divided by credits, for that semester\u2019s graded courses only.</li>' +
    '<li><b>Planned versus recorded.</b> Roadmap credits come from the curriculum data. Recorded credits are what you entered. Planned semesters are never counted as results.</li>' +
    '<li><b>Rounding.</b> Figures are shown to two decimals and compared as shown, so a change smaller than 0.01 is reported as \u201cthe same\u201d.</li></ul>';

  // model: { history, observations, compare, periods, ui }
  function render(m) {
    const h = m.history;
    if (!h.hasAnyRecord) return emptyNoRecords();
    const parts = [];
    parts.push('<p class="ins-lead">A look back at your own records. It describes what is recorded and does not predict, rank or explain.</p>');
    if (!h.history.length) {
      parts.push(emptyNoSemesters(h));
      if (m.observations.length) parts.push('<h3>Observations</h3>' + observations(m.observations));
      parts.push('<details class="ins-method"><summary>How these figures are made</summary>' + METHOD + '</details>');
      return parts.join('');
    }
    parts.push('<h3>Observations</h3>' + observations(m.observations));
    parts.push('<h3>Semester by semester</h3>' + historyTable(h));
    parts.push('<h3>CGPA over time</h3>' + progressionChart(h));
    parts.push('<h3>Credits by semester</h3>' + creditBars(h));
    parts.push('<h3>Compare two periods</h3>' + compareBlock(h, m.compare, m.ui, m.periods));
    parts.push('<h3>Grade distribution</h3>' + (distribution(h) || '<p class="ins-chart-empty">No graded courses to count yet.</p>'));
    parts.push('<h3>Course grades</h3>' + courseLists(h));
    parts.push('<h3>Changes recorded</h3>' + changes(h));
    parts.push('<details class="ins-method"><summary>How these figures are made</summary>' + METHOD + '</details>');
    return parts.join('');
  }

  root.GradacusInsightsView = { esc, render, historyTable, progressionChart, creditBars, distribution, compareBlock, observations, courseLists, changes, emptyNoRecords, emptyNoSemesters, yScale, METHOD };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GradacusInsightsView;
})(typeof globalThis !== 'undefined' ? globalThis : this);
