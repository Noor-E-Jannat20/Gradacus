'use strict';
/*
 * Gradacus: reminder service preflight. Run it before relying on the reminder emails:
 *
 *     node functions/check-deps.js            files, modules and what they export (no secrets, no network)
 *     node functions/check-deps.js --env      the same, plus the settings the runner reads from its environment
 *
 * It never connects to Firebase or to the mail server and never prints a secret. Exit code 1 if anything blocking is missing.
 * The checks themselves are in inspect() so they can be tested (src/reminder-setup.test.js).
 */
const fs = require('fs');
const path = require('path');

const REQUIRED_MODULES = ['firebase-admin', 'nodemailer'];
const REQUIRED_FILES = [
  { rel: 'run-reminders.js', why: 'the runner started by the workflow' },
  { rel: 'lib/process.js', why: 'per-user reminder logic (exactly-once claims, retries)', exports: ['processUser'] },
  { rel: 'lib/quota.js', why: 'daily e-mail cap counter', exports: ['makeQuota', 'dayKey'] }
];
const NEEDED_ENV = ['FIREBASE_SERVICE_ACCOUNT', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'];

const result = (level, name, detail) => ({ level, name, detail });   // level: ok | warn | fail

// io lets the tests supply a fake file system / module loader / environment.
function inspect(io) {
  const root = io.root;
  const out = [];
  const exists = rel => io.exists(path.join(root, rel));

  // Node version
  const major = parseInt(String(io.nodeVersion || '').replace(/^v/, ''), 10);
  out.push(major >= 18 ? result('ok', 'Node.js', `v${major}`) : result('fail', 'Node.js', `v${major || '?'} found, 18 or newer is needed`));

  // Project files
  REQUIRED_FILES.forEach(f => {
    if (!exists(f.rel)) { out.push(result('fail', f.rel, `missing (${f.why})`)); return; }
    if (!f.exports) { out.push(result('ok', f.rel, 'present')); return; }
    try {
      const mod = io.load(path.join(root, f.rel));
      const missing = f.exports.filter(k => typeof mod[k] !== 'function');
      out.push(missing.length ? result('fail', f.rel, `does not export: ${missing.join(', ')}`) : result('ok', f.rel, `exports ${f.exports.join(', ')}`));
    } catch (e) {
      out.push(result('fail', f.rel, `could not be loaded: ${e && e.message}`));
    }
  });

  // Dependencies: declared and installed
  if (!exists('package.json')) {
    out.push(result('fail', 'package.json', 'missing: the workflow has nothing to install firebase-admin and nodemailer from'));
  } else {
    let pkg = null;
    try { pkg = JSON.parse(io.read(path.join(root, 'package.json'))); } catch (e) { out.push(result('fail', 'package.json', 'is not valid JSON')); }
    if (pkg) {
      const declared = Object.assign({}, pkg.dependencies, pkg.optionalDependencies);
      const undeclared = REQUIRED_MODULES.filter(m => !declared[m]);
      out.push(undeclared.length ? result('fail', 'package.json', `does not declare: ${undeclared.join(', ')}`) : result('ok', 'package.json', 'declares firebase-admin and nodemailer'));
    }
  }
  REQUIRED_MODULES.forEach(m => {
    try { io.resolve(m, root); out.push(result('ok', m, 'installed')); }
    catch (_) { out.push(result('fail', m, 'not installed (run npm install in functions/)')); }
  });

  // Things outside this folder that the setup guide relies on
  out.push(io.exists(path.join(root, '..', '.github', 'workflows', 'reminders.yml'))
    ? result('ok', '.github/workflows/reminders.yml', 'present')
    : result('warn', '.github/workflows/reminders.yml', 'not in this copy of the project; the guide says the schedule runs from it'));
  out.push(exists('index.js')
    ? result('ok', 'functions/index.js', 'present (only needed for the Blaze-plan Cloud Function)')
    : result('ok', 'functions/index.js', 'absent: fine, the GitHub Actions runner is used instead'));

  // Environment (only with --env, so the file/module checks can run on a developer machine)
  if (io.checkEnv) {
    const env = io.env || {};
    const get = k => (env[k] && String(env[k]).trim()) || '';
    NEEDED_ENV.forEach(k => { if (!get(k)) out.push(result('fail', k, 'not set')); });

    const sa = get('FIREBASE_SERVICE_ACCOUNT');
    if (sa) {
      try {
        const j = JSON.parse(sa);
        const miss = ['project_id', 'client_email', 'private_key'].filter(k => !j[k]);
        if (miss.length) out.push(result('fail', 'FIREBASE_SERVICE_ACCOUNT', `JSON is missing: ${miss.join(', ')}`));
        else {
          out.push(result('ok', 'FIREBASE_SERVICE_ACCOUNT', 'valid service-account JSON'));
          if (io.firebaseProject && j.project_id !== io.firebaseProject) out.push(result('fail', 'FIREBASE_SERVICE_ACCOUNT', `belongs to project "${j.project_id}", but this app uses "${io.firebaseProject}"`));
        }
      } catch (_) { out.push(result('fail', 'FIREBASE_SERVICE_ACCOUNT', 'is not valid JSON (paste the whole key file as one secret)')); }
    }
    const port = get('SMTP_PORT');
    if (port && !['25', '465', '587', '2525'].includes(port)) out.push(result('warn', 'SMTP_PORT', `${port} is unusual; 587 (STARTTLS) or 465 (SSL) are expected`));
    const from = get('MAIL_FROM');
    if (from && !/@/.test(from)) out.push(result('fail', 'MAIL_FROM', 'does not look like an e-mail address'));
    const app = get('APP_URL');
    if (app && !/^https:\/\//i.test(app)) out.push(result('warn', 'APP_URL', 'should start with https:// so the link in each e-mail works'));
    const tz = get('DEFAULT_TIMEZONE');
    if (tz) { try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch (_) { out.push(result('fail', 'DEFAULT_TIMEZONE', `"${tz}" is not a valid time zone`)); } }
    ['DAILY_EMAIL_CAP', 'LOOP_MINUTES', 'POLL_SECONDS', 'CONCURRENCY', 'RUN_BUDGET_MS'].forEach(k => {
      const v = get(k);
      if (v && !/^\d+$/.test(v)) out.push(result('fail', k, `"${v}" is not a whole number`));
    });
    if (!out.some(r => r.level === 'fail' && NEEDED_ENV.includes(r.name))) out.push(result('ok', 'environment', 'required settings are present'));
  }
  return out;
}

function realIo(checkEnv) {
  const root = __dirname;
  let firebaseProject = '';
  try { firebaseProject = JSON.parse(fs.readFileSync(path.join(root, '..', '.firebaserc'), 'utf8')).projects.default; } catch (_) { /* optional */ }
  return {
    root, checkEnv, env: process.env, nodeVersion: process.version, firebaseProject,
    exists: p => fs.existsSync(p),
    read: p => fs.readFileSync(p, 'utf8'),
    load: p => require(p),
    resolve: (m, from) => require.resolve(m, { paths: [from] })
  };
}

if (require.main === module) {
  const rows = inspect(realIo(process.argv.includes('--env')));
  const mark = { ok: 'OK  ', warn: 'WARN', fail: 'FAIL' };
  rows.forEach(r => console.log(`${mark[r.level]}  ${r.name}: ${r.detail}`));
  const failed = rows.filter(r => r.level === 'fail').length;
  console.log(failed ? `\n${failed} blocking problem(s): reminder e-mails will not run until they are fixed.` : '\nNothing blocking found.');
  process.exit(failed ? 1 : 0);
}

module.exports = { inspect, REQUIRED_MODULES, REQUIRED_FILES, NEEDED_ENV };
