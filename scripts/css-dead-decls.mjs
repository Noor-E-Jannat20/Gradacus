// Finds (and with --write removes) declarations that can never apply because a LATER rule in the SAME at-rule context, for
// EVERY selector the earlier rule serves, sets the same property with equal or higher importance. Same selector text means the
// same specificity, so the later one always wins. Anything uncertain is left alone: shorthand/longhand pairs, rules in different
// at-rule contexts, selectors that are only partly covered, and later values that use var() (which can be invalid at run time).
// Usage: node scripts/css-dead-decls.mjs [styles.css] [--write] [--list] [--from LINE] [--to LINE]
import postcss from 'postcss';
import { readFileSync, writeFileSync } from 'node:fs';
const file = process.argv.find(a => a.endsWith('.css')) || 'styles.css';
const css = readFileSync(file, 'utf8'); const root = postcss.parse(css, { from: file });
const ctxOf = n => { const c = []; for (let p = n.parent; p && p.type !== 'root'; p = p.parent) if (p.type === 'atrule') c.unshift('@' + p.name + ' ' + p.params); return c.join(' > '); };
const norm = s => s.replace(/\s+/g, ' ').trim();
const rules = []; root.walkRules(r => { if (r.parent && r.parent.type === 'atrule' && /keyframes|font-face/.test(r.parent.name)) return; rules.push({ r, ctx: ctxOf(r), sels: r.selectors.map(norm) }); });
// index: ctx|selector|prop -> list of {order, important, value}
const idx = new Map();
rules.forEach((x, order) => x.r.each(d => { if (d.type !== 'decl') return; x.sels.forEach(s => { const k = x.ctx + '|' + s + '|' + d.prop.toLowerCase(); (idx.get(k) || idx.set(k, []).get(k)).push({ order, imp: !!d.important, val: d.value }); }); }));
const dead = [];
rules.forEach((x, order) => x.r.each(d => {
  if (d.type !== 'decl') return;
  const prop = d.prop.toLowerCase(); if (prop.startsWith('--')) return;            // custom properties: leave
  const covered = x.sels.every(s => (idx.get(x.ctx + '|' + s + '|' + prop) || []).some(o => o.order > order && (o.imp || !d.important) && !/var\(|dvh|svh|lvh|dvw|svw|lvw|clamp\(|min\(|max\(|color-mix|oklch|oklab|lab\(|lch\(|env\(|calc-size|anchor/i.test(o.val) && o.val.trim() !== ''));
  if (covered) dead.push({ d, line: d.source.start.line, sel: x.sels.join(', ').slice(0, 70), prop, val: d.value });
}));
const arg = n => { const i = process.argv.indexOf(n); return i > -1 ? +process.argv[i + 1] : null; };
const from = arg('--from'), to = arg('--to');
if (from !== null || to !== null) { for (let i = dead.length - 1; i >= 0; i--) if ((from !== null && dead[i].line < from) || (to !== null && dead[i].line > to)) dead.splice(i, 1); }
console.log(`dead declarations: ${dead.length} of ${(css.match(/;/g) || []).length} (file ${file})`);
if (process.argv.includes('--list')) dead.forEach(x => console.log(`${String(x.line).padStart(5)}  ${x.sel}  {${x.prop}: ${x.val}}`));
if (process.argv.includes('--write')) {
  dead.forEach(x => x.d.remove());
  // drop rules that became empty
  root.walkRules(r => { if (!r.nodes || !r.nodes.length) r.remove(); });
  root.walkAtRules(a => { if (a.nodes && !a.nodes.length) a.remove(); });
  writeFileSync(file, root.toString()); console.log('written');
}
