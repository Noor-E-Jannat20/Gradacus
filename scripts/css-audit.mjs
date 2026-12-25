// Read-only CSS audit. Usage: node scripts/css-audit.mjs [file] [--json]
// Reports size, !important use, duplicated selectors, and properties declared more than once for the same selector in the
// same context. It changes nothing. Uses postcss (already installed as a dependency of vite).
import postcss from 'postcss';
import { readFileSync } from 'node:fs';
const file = process.argv.find(a => a.endsWith('.css')) || 'styles.css';
const css = readFileSync(file, 'utf8');
const root = postcss.parse(css, { from: file });
const ctxOf = n => { const c = []; for (let p = n.parent; p && p.type !== 'root'; p = p.parent) if (p.type === 'atrule') c.unshift('@' + p.name + ' ' + p.params); return c.join(' > '); };
let rules = 0, decls = 0, important = 0; const sel = new Map(), importantBySel = [];
root.walkRules(r => {
  if (r.parent && r.parent.type === 'atrule' && /keyframes/.test(r.parent.name)) return;
  rules++;
  r.selectors.forEach(s => {
    const key = ctxOf(r) + ' | ' + s.replace(/\s+/g, ' ').trim();
    if (!sel.has(key)) sel.set(key, []); sel.get(key).push(r);
  });
  r.walkDecls(d => { decls++; if (d.important) { important++; importantBySel.push(d.source.start.line); } });
});
const dupSelectors = [...sel.entries()].filter(([, v]) => v.length > 1);
const conflicts = [];
dupSelectors.forEach(([k, rs]) => {
  const seen = new Map();
  rs.forEach(r => r.walkDecls(d => { const p = d.prop; if (!seen.has(p)) seen.set(p, []); seen.get(p).push({ v: d.value + (d.important ? ' !important' : ''), line: d.source.start.line }); }));
  seen.forEach((arr, p) => { if (arr.length > 1 && new Set(arr.map(x => x.v)).size > 1) conflicts.push({ selector: k, prop: p, values: arr }); });
});
const cycleBlocks = (css.match(/\/\* =+\s*\n\s*Cycle \d+/g) || []).length;
const out = { file, lines: css.split('\n').length, bytes: Buffer.byteLength(css), rules, declarations: decls, important, importantPct: +(100 * important / decls).toFixed(1),
  distinctSelectors: sel.size, selectorsDeclaredInMoreThanOneRule: dupSelectors.length, conflictingDeclarations: conflicts.length, cycleOverrideBlocks: cycleBlocks };
if (process.argv.includes('--json')) console.log(JSON.stringify(Object.assign(out, { conflicts: conflicts.slice(0, 400) }), null, 1));
else {
  console.log(out);
  console.log('\nTop selectors by number of rules that declare them:');
  dupSelectors.sort((a, b) => b[1].length - a[1].length).slice(0, 12).forEach(([k, v]) => console.log(String(v.length).padStart(3), k.slice(0, 120)));
}
