import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { inspect, REQUIRED_MODULES, REQUIRED_FILES, NEEDED_ENV } = require('../functions/check-deps.js');

const FN = '/proj/functions';
// A fake file system / module loader so every situation can be tested.
function io(over = {}) {
  const files = new Set(over.files || [
    FN + '/run-reminders.js', FN + '/lib/process.js', FN + '/lib/quota.js', FN + '/package.json', '/proj/.github/workflows/reminders.yml'
  ]);
  const modules = over.modules || { [FN + '/lib/process.js']: { processUser() {} }, [FN + '/lib/quota.js']: { makeQuota() {}, dayKey() {} } };
  const installed = new Set(over.installed || ['firebase-admin', 'nodemailer']);
  return {
    root: FN, nodeVersion: over.nodeVersion || 'v20.11.0', checkEnv: !!over.env, env: over.env || {}, firebaseProject: over.project,
    exists: p => files.has(p),
    read: p => (p === FN + '/package.json' ? (over.pkg || JSON.stringify({ dependencies: { 'firebase-admin': '^12', nodemailer: '^6' } })) : ''),
    load: p => { if (!(p in modules)) throw new Error('Cannot find module ' + p); return modules[p]; },
    resolve: m => { if (!installed.has(m)) throw new Error('nope'); return m; }
  };
}
const fails = rows => rows.filter(r => r.level === 'fail').map(r => r.name);
const goodEnv = () => ({
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: 'gradacus-fd082', client_email: 'a@b.iam.gserviceaccount.com', private_key: 'SECRET-KEY-MATERIAL' }),
  SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'me@gmail.com', SMTP_PASS: 'SECRET-PASSWORD', MAIL_FROM: 'Gradacus <me@gmail.com>'
});

describe('reminder setup check: files and modules', () => {
  it('passes when everything is in place', () => {
    expect(fails(inspect(io()))).toEqual([]);
  });
  it('names each missing project file', () => {
    const r = inspect(io({ files: [FN + '/run-reminders.js', FN + '/package.json'] }));
    expect(fails(r)).toEqual(['lib/process.js', 'lib/quota.js']);
  });
  it('fails when a library does not export what the runner calls', () => {
    const r = inspect(io({ modules: { [FN + '/lib/process.js']: {}, [FN + '/lib/quota.js']: { makeQuota() {}, dayKey() {} } } }));
    expect(fails(r)).toEqual(['lib/process.js']);
    expect(r.find(x => x.name === 'lib/process.js').detail).toMatch(/processUser/);
  });
  it('fails when a library cannot even be loaded', () => {
    const r = inspect(io({ modules: { [FN + '/lib/quota.js']: { makeQuota() {}, dayKey() {} } } }));
    expect(r.find(x => x.name === 'lib/process.js').detail).toMatch(/could not be loaded/);
  });
  it('fails when package.json is missing, broken or does not declare the libraries', () => {
    const noPkg = inspect(io({ files: [FN + '/run-reminders.js', FN + '/lib/process.js', FN + '/lib/quota.js'] }));
    expect(fails(noPkg)).toContain('package.json');
    expect(fails(inspect(io({ pkg: '{nope' })))).toContain('package.json');
    expect(fails(inspect(io({ pkg: JSON.stringify({ dependencies: { nodemailer: '^6' } }) })))).toContain('package.json');
  });
  it('fails when a library is declared but not installed', () => {
    expect(fails(inspect(io({ installed: ['nodemailer'] })))).toEqual(['firebase-admin']);
  });
  it('fails on an old Node.js', () => {
    expect(fails(inspect(io({ nodeVersion: 'v16.20.0' })))).toEqual(['Node.js']);
  });
  it('only warns when the GitHub workflow file is not in this copy', () => {
    const r = inspect(io({ files: [FN + '/run-reminders.js', FN + '/lib/process.js', FN + '/lib/quota.js', FN + '/package.json'] }));
    expect(fails(r)).toEqual([]);
    expect(r.find(x => x.level === 'warn').name).toBe('.github/workflows/reminders.yml');
  });
});

describe('reminder setup check: environment', () => {
  it('passes a complete, valid environment for the right project', () => {
    expect(fails(inspect(io({ env: goodEnv(), project: 'gradacus-fd082' })))).toEqual([]);
  });
  it('lists every missing required setting', () => {
    expect(fails(inspect(io({ env: {} })))).toEqual(NEEDED_ENV);
  });
  it('rejects a service account that is not JSON, is incomplete, or belongs to another project', () => {
    expect(fails(inspect(io({ env: { ...goodEnv(), FIREBASE_SERVICE_ACCOUNT: 'not json' } })))).toEqual(['FIREBASE_SERVICE_ACCOUNT']);
    expect(fails(inspect(io({ env: { ...goodEnv(), FIREBASE_SERVICE_ACCOUNT: '{"project_id":"x"}' } })))).toEqual(['FIREBASE_SERVICE_ACCOUNT']);
    expect(fails(inspect(io({ env: goodEnv(), project: 'some-other-project' })))).toEqual(['FIREBASE_SERVICE_ACCOUNT']);
  });
  it('checks sender, port, URL, time zone and the numeric limits', () => {
    const r = inspect(io({ env: { ...goodEnv(), MAIL_FROM: 'nobody', SMTP_PORT: '1234', APP_URL: 'http://x', DEFAULT_TIMEZONE: 'Mars/Base', DAILY_EMAIL_CAP: 'lots', LOOP_MINUTES: '320' } }));
    expect(fails(r).sort()).toEqual(['DAILY_EMAIL_CAP', 'DEFAULT_TIMEZONE', 'MAIL_FROM']);
    expect(r.filter(x => x.level === 'warn').map(x => x.name)).toEqual(expect.arrayContaining(['SMTP_PORT', 'APP_URL']));
  });
  it('never prints a secret', () => {
    const out = JSON.stringify(inspect(io({ env: goodEnv() })));
    expect(out).not.toMatch(/SECRET-KEY-MATERIAL|SECRET-PASSWORD|me@gmail\.com/);
  });
  it('does not check the environment unless asked', () => {
    expect(inspect(io({ env: undefined })).some(r => NEEDED_ENV.includes(r.name))).toBe(false);
  });
});

describe('the check matches the runner and the project', () => {
  const runner = readFileSync(join(root, 'functions/run-reminders.js'), 'utf8');
  it('lists exactly what run-reminders.js requires', () => {
    const required = [...runner.matchAll(/require\('([^']+)'\)/g)].map(m => m[1]).sort();
    const expected = [...REQUIRED_MODULES, ...REQUIRED_FILES.filter(f => f.rel.startsWith('lib/')).map(f => './' + f.rel.replace(/\.js$/, ''))].sort();
    expect(required).toEqual(expected);
  });
  it('requires exactly the library functions the runner calls', () => {
    expect(runner).toMatch(/const \{ processUser \} = require\('\.\/lib\/process'\)/);
    expect(runner).toMatch(/const \{ makeQuota, dayKey \} = require\('\.\/lib\/quota'\)/);
  });
  it('functions/ is CommonJS even though the project root is an ES module (otherwise require() fails on start)', () => {
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).type).toBe('module');
    expect(JSON.parse(readFileSync(join(root, 'functions/package.json'), 'utf8')).type).toBe('commonjs');
  });
  it('the project the check expects is the one the app and .firebaserc use', () => {
    expect(JSON.parse(readFileSync(join(root, '.firebaserc'), 'utf8')).projects.default).toBe('gradacus-fd082');
    expect(readFileSync(join(root, 'app.js'), 'utf8')).toContain('projectId: "gradacus-fd082"');
  });
  it('keeps e-mail addresses and deadline titles out of the log unless DIAGNOSTIC_VERBOSE=1', () => {
    expect(runner).toContain("env('DIAGNOSTIC_VERBOSE') === '1'");
    expect(runner).toMatch(/if \(verbose\) \{\s*try \{ accountEmail/);
    expect(runner).toMatch(/if \(verbose\) \{\s*const items/);
  });
  it('saves the e-mail counter even when a run ends with an error', () => {
    expect(runner).toMatch(/finally \{[\s\S]*quota\.flush\(\)[\s\S]*transporter\.close\(\)/);
  });
});
