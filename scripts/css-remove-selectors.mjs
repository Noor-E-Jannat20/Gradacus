// Removes whole rules whose EVERY selector matches one of the given regexes (e.g. a component proven to be gone).
// Usage: node scripts/css-remove-selectors.mjs '^\.comet-dial' '^\.db-dial' [--write]   (dry run unless --write)
import postcss from 'postcss'; import { readFileSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2).filter(a => !a.startsWith('--')), res = args.map(a => new RegExp(a));
const root = postcss.parse(readFileSync('styles.css', 'utf8'), { from: 'styles.css' }); let n = 0, lines = [];
root.walkRules(r => { if (r.parent && r.parent.type === 'atrule' && /keyframes/.test(r.parent.name)) return;
  if (r.selectors.every(s => res.some(re => re.test(s.trim())))) { n++; lines.push(r.source.start.line + ': ' + r.selector.slice(0, 70)); r.remove(); } });
root.walkAtRules(a => { if (a.nodes && !a.nodes.length) a.remove(); });
console.log(n + ' rules ' + (process.argv.includes('--write') ? 'removed' : 'would be removed')); lines.forEach(l => console.log('  ' + l));
if (process.argv.includes('--write')) writeFileSync('styles.css', root.toString());
