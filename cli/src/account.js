'use strict';
// Account Vault Semplice nella CLI: facoltativo, la CLI funziona tutta anche senza.
//
// Accesso: la CLI apre un piccolo server su 127.0.0.1 (porta scelta dal sistema), apre il browser su
// vaultsemplice.com/connect con l'impronta di un segreto casuale (PKCE) e aspetta. Nel browser si accede
// o si crea l'account come sul sito, si preme "Collega" e il sito rimanda un codice usa e getta a
// http://127.0.0.1:<porta>/callback. La CLI lo scambia, con il segreto, con un token suo, salvato in
// ~/.vault-cli/account.json (solo per l'utente). Il token si revoca con `vault logout` o dalle
// impostazioni del sito. Al server vanno solo: tipo di azione (creato/aperto/chiavi) e tipo di vault,
// mai nomi di file, contenuti o password.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const ui = require('./ui');
const { writeFileSafe, readFileBounded, printable } = require('./safe');
const i18n = require('./i18n');

const PROD_SITE = 'https://vaultsemplice.com';
let candidate;
try { candidate = new URL(process.env.VAULT_SITE_URL || PROD_SITE); } catch { /* offline use remains available */ }
const isDev = !!candidate && candidate.origin !== PROD_SITE;
const invalidSite = !candidate || candidate.username || candidate.password || candidate.pathname !== '/' || candidate.search || candidate.hash ||
    (isDev && (process.env.VAULT_ALLOW_DEV_SITE !== '1' || !(candidate.protocol === 'https:' || (candidate.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(candidate.hostname)))));
const SITE = invalidSite ? PROD_SITE : candidate.origin;
const DIR = path.join(process.env.HOME || process.env.USERPROFILE || os.homedir(), '.vault-cli');
const FILE = path.join(DIR, isDev ? `account-dev-${crypto.createHash('sha256').update(SITE).digest('hex').slice(0, 24)}.json` : 'account.json');
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;
const HINT_EVERY_MS = 7 * 24 * 60 * 60 * 1000;
const UA = `VaultCLI/${require('../package.json').version} (${process.platform})`;

const TEXT = {
  en: {
    opening: 'Opening your browser to sign in to Vault Semplice...',
    openingSignup: 'Opening your browser to create your Vault Semplice account...',
    notOpening: 'If the browser does not open, copy this address into it:',
    waiting: 'Waiting for you in the browser (5 minutes, Ctrl+C to cancel)...',
    connected: 'Connected as {email}.',
    cancelled: 'Sign-in cancelled: nothing was connected.',
    timeout: 'Sign-in expired. Run "vault login" to try again.',
    failed: 'Sign-in did not work: {message}',
    already: 'Already connected as {email}. Use "vault logout" first to change account.',
    loggedOutLocal: 'Disconnected on this computer, but the website did not confirm it. Remove this connection on the website: Settings > Account > Sign-in and security.',
    untrustedServer: 'VAULT_SITE_URL points to an address that is not allowed. Remove that variable to use vaultsemplice.com.',
    loggedOut: 'Disconnected. This computer no longer has access to your account.',
    notConnected: 'Not connected to an account (optional: the CLI works the same).',
    expired: 'The connection to your account has expired or was removed. Run "vault login" to connect again.',
    offline: 'Could not reach vaultsemplice.com: {message}',
    whoami: '{email}',
    whoamiNone: 'not connected',
    hint: 'Got a Vault Semplice account? Connect it with "vault login" to see your activity here. New? "vault signup". Optional.',
    hintOff: 'To stop this tip: vault hints off',
    hintsNow: 'Tips are now {state}.',
    on: 'on', off: 'off',
    memberSince: 'Member since {date}',
    verified: 'email confirmed', unverified: 'email not confirmed',
    twoFactorApp: 'authenticator app', twoFactorEmail: 'email code at sign-in',
    google: 'Google',
    activity: 'Activity',
    today: 'Today', week: '7 days', month: '30 days', total: 'Total',
    streak: 'Streak: {n} days in a row (best {best})',
    streakOne: 'Streak: 1 day (best {best})',
    streakNone: 'No streak yet: create or open a vault to start one',
    created: 'Vaults created', opened: 'Vaults opened', keys: 'Key pairs',
    kinds: 'Vaults created by type',
    kindStd: 'Password', kindPq: 'Post-quantum', kindCore: 'Core Lock', kindText: 'Encrypted text',
    weeks: 'Last {n} weeks',
    less: 'less', more: 'more',
    days: ['Mon', '', 'Wed', '', 'Fri', '', ''],
    level: 'Level {level} · {xp} XP · {goals} goals reached',
    apps: 'Connected apps',
    thisApp: 'this one',
    usedNow: 'used now', usedAgo: 'used {when}', neverUsed: 'not used yet',
    clients: { cli: 'Vault CLI', windows: 'Vault Semplice for Windows', desktop: 'Vault Semplice for macOS/Linux' },
    sessions: 'Browsers signed in: {n}',
    fullDashboard: 'Full dashboard: {url}',
    menuTitle: 'Account',
    menuSignIn: 'Sign in (opens the browser)',
    menuSignUp: 'Create an account (opens the browser)',
    menuSignInHint: 'optional: see your activity and goals here',
    menuRefresh: 'Refresh',
    menuWeb: 'Open the dashboard on the website',
    menuLogout: 'Disconnect this computer',
    menuBack: '← Back',
    menuEntry: 'Account',
    menuEntryHintIn: 'connected as {email}',
    menuEntryHintOut: 'sign in or create an account (optional)',
    loading: 'Loading your account...',
  },
  it: {
    opening: 'Apro il browser per accedere a Vault Semplice...',
    openingSignup: 'Apro il browser per creare il tuo account Vault Semplice...',
    notOpening: 'Se il browser non si apre, copia questo indirizzo:',
    waiting: 'Ti aspetto nel browser (5 minuti, Ctrl+C per annullare)...',
    connected: 'Collegato come {email}.',
    cancelled: 'Accesso annullato: non è stato collegato nulla.',
    timeout: 'Accesso scaduto. Riprova con "vault login".',
    failed: 'Accesso non riuscito: {message}',
    already: 'Sei già collegato come {email}. Per cambiare account prima "vault logout".',
    loggedOutLocal: 'Scollegato da questo computer, ma il sito non lo ha confermato. Togli il collegamento anche dal sito: Impostazioni > Account > Accesso e sicurezza.',
    untrustedServer: 'VAULT_SITE_URL indica un indirizzo non consentito. Togli quella variabile per usare vaultsemplice.com.',
    loggedOut: 'Scollegato. Questo computer non ha più accesso al tuo account.',
    notConnected: 'Nessun account collegato (facoltativo: la CLI funziona lo stesso).',
    expired: 'Il collegamento al tuo account è scaduto o è stato tolto. Ricollegalo con "vault login".',
    offline: 'Non riesco a raggiungere vaultsemplice.com: {message}',
    whoami: '{email}',
    whoamiNone: 'non collegato',
    hint: 'Hai un account Vault Semplice? Collegalo con "vault login" per vedere qui la tua attività. Nuovo? "vault signup". È facoltativo.',
    hintOff: 'Per non vedere più questo suggerimento: vault hints off',
    hintsNow: 'Suggerimenti {state}.',
    on: 'attivi', off: 'disattivati',
    memberSince: 'Iscritto dal {date}',
    verified: 'email confermata', unverified: 'email non confermata',
    twoFactorApp: 'app di autenticazione', twoFactorEmail: "codice via email all'accesso",
    google: 'Google',
    activity: 'Attività',
    today: 'Oggi', week: '7 giorni', month: '30 giorni', total: 'Totale',
    streak: 'Serie: {n} giorni di fila (record {best})',
    streakOne: 'Serie: 1 giorno (record {best})',
    streakNone: 'Nessuna serie: crea o apri un vault per iniziarne una',
    created: 'Vault creati', opened: 'Vault aperti', keys: 'Coppie di chiavi',
    kinds: 'Vault creati per tipo',
    kindStd: 'Password', kindPq: 'Post-quantum', kindCore: 'Core Lock', kindText: 'Testo cifrato',
    weeks: 'Ultime {n} settimane',
    less: 'meno', more: 'più',
    days: ['lun', '', 'mer', '', 'ven', '', ''],
    level: 'Livello {level} · {xp} XP · {goals} obiettivi raggiunti',
    apps: 'App collegate',
    thisApp: 'questa',
    usedNow: 'usata ora', usedAgo: 'usata {when}', neverUsed: 'mai usata',
    clients: { cli: 'Vault CLI', windows: 'Vault Semplice per Windows', desktop: 'Vault Semplice per macOS/Linux' },
    sessions: 'Browser con accesso: {n}',
    fullDashboard: 'Dashboard completa: {url}',
    menuTitle: 'Account',
    menuSignIn: 'Accedi (si apre il browser)',
    menuSignUp: 'Crea un account (si apre il browser)',
    menuSignInHint: 'facoltativo: vedi qui attività e obiettivi',
    menuRefresh: 'Aggiorna',
    menuWeb: 'Apri la dashboard sul sito',
    menuLogout: 'Scollega questo computer',
    menuBack: '← Indietro',
    menuEntry: 'Account',
    menuEntryHintIn: 'collegato come {email}',
    menuEntryHintOut: 'accedi o crea un account (facoltativo)',
    loading: 'Carico il tuo account...',
  },
};

const lang = () => (i18n.loadLanguage() === 'it' ? 'it' : 'en');
function tr(key, vars = {}) {
  const v = TEXT[lang()][key] ?? TEXT.en[key] ?? key;
  return typeof v === 'string' ? v.replace(/\{(\w+)\}/g, (_m, k) => (k in vars ? printable(vars[k]) : `{${k}}`)) : v;
}

/* ---------------------------------------------------------------- file locale */

function readState() {
  if (invalidSite) return {};
  try { const s = JSON.parse(readFileBounded(FILE, 1024 * 1024).toString('utf8')); return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; } catch { return {}; }
}
function writeState(state) {
  if (invalidSite) throw new Error(tr('untrustedServer'));
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  writeFileSafe(FILE, JSON.stringify(state, null, 2), { mode: 0o600 });
}
function forgetToken(expected) {
  const s = readState();
  if (expected !== undefined && s.token !== expected) return;
  delete s.token; delete s.email; delete s.name; delete s.connectedAt;
  writeState(s);
}
const currentEmail = () => { const s = readState(); return s.token && s.email ? s.email : null; };

/* ---------------------------------------------------------------- rete */

async function api(pathname, { method = 'GET', body, token, timeout = 15000 } = {}) {
  if (invalidSite) throw new Error(tr('untrustedServer'));
  const headers = { 'user-agent': UA, accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(SITE + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeout), redirect: 'error' });
  let json = null; try { json = await res.json(); } catch { /* corpo vuoto */ }
  return { status: res.status, json };
}

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function deviceLabel() {
  const os_ = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' }[process.platform] || process.platform;
  const host = os.hostname().replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 40);
  return host ? `${host} (${os_})` : os_;
}

function openBrowser(url) {
  if (process.env.VAULT_NO_BROWSER === '1') return; // prove automatiche
  try {
    if (process.platform === 'win32') execFile('rundll32', ['url.dll,FileProtocolHandler', url], { windowsHide: true }, () => {});
    else if (process.platform === 'darwin') execFile('open', [url], () => {});
    else execFile('xdg-open', [url], () => {});
  } catch { /* l'indirizzo è comunque stampato */ }
}

/* ---------------------------------------------------------------- accesso */

async function login({ mode = 'signin' } = {}) {
  if (invalidSite) { ui.error(tr('untrustedServer')); return false; }
  const existing = currentEmail();
  if (existing) { ui.info(tr('already', { email: existing })); return true; }

  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(18));
  const server = http.createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  const params = new URLSearchParams({ client: 'cli', challenge, state, port: String(port), lang: lang(), mode: mode === 'signup' ? 'signup' : 'signin', device: deviceLabel() });
  const url = `${SITE}/connect?${params}`;
  const finish = (res, result) => {
    res.writeHead(302, { location: `${SITE}/connect/done?result=${result}&client=cli&lang=${lang()}`, 'cache-control': 'no-store', connection: 'close' });
    res.end();
  };

  console.log('');
  ui.info(tr(mode === 'signup' ? 'openingSignup' : 'opening'));
  console.log(ui.c('gray', `  ${tr('notOpening')}`));
  console.log(`  ${ui.c('cyan', url)}`);
  console.log(ui.c('gray', `  ${tr('waiting')}`));
  openBrowser(url);

  const outcome = await new Promise((resolve) => {
    let settled = false;
    const done = (value) => { if (settled) return; settled = true; clearTimeout(timer); process.removeListener('SIGINT', onSigint); resolve(value); };
    const timer = setTimeout(() => done({ kind: 'timeout' }), LOGIN_TIMEOUT_MS);
    const onSigint = () => done({ kind: 'cancelled' });
    process.once('SIGINT', onSigint);
    let answered = false;
    server.on('request', async (req, res) => {
      let u;
      try { u = new URL(req.url, 'http://127.0.0.1'); } catch { res.writeHead(400, { connection: 'close' }); res.end(); return; }
      if (req.method !== 'GET' || u.pathname !== '/callback') { res.writeHead(404, { connection: 'close' }); res.end(); return; }
      if (u.searchParams.get('state') !== state) { res.writeHead(400, { 'content-type': 'text/plain', connection: 'close' }); res.end('Invalid request'); return; }
      if (answered || settled) { res.writeHead(409, { connection: 'close' }); res.end(); return; } // il browser ha ricaricato la pagina
      answered = true;
      if (u.searchParams.get('error')) { finish(res, 'cancelled'); done({ kind: 'cancelled' }); return; }
      try {
        const r = await api('/api/connect/token', { method: 'POST', body: { code: u.searchParams.get('code') || '', verifier } });
        if (settled) return;
        if (r.status !== 201 || typeof r.json?.token !== 'string' || !r.json.token || typeof r.json?.user?.email !== 'string') throw new Error(r.json?.error || `HTTP ${r.status}`);
        finish(res, 'ok');
        done({ kind: 'ok', data: r.json });
      } catch (err) {
        if (settled) return;
        finish(res, 'error');
        done({ kind: 'error', message: err.message });
      }
    });
  });
  server.close();
  server.closeAllConnections?.();

  if (outcome.kind === 'ok') {
    const s = readState();
    Object.assign(s, { token: outcome.data.token, email: outcome.data.user.email, name: outcome.data.user.name || '', connectedAt: Date.now() });
    writeState(s);
    ui.success(tr('connected', { email: outcome.data.user.email }));
    return true;
  }
  if (outcome.kind === 'cancelled') ui.warn(tr('cancelled'));
  else if (outcome.kind === 'timeout') ui.warn(tr('timeout'));
  else ui.error(tr('failed', { message: outcome.message }));
  return false;
}

async function logout() {
  const s = readState();
  if (!s.token) { ui.info(tr('notConnected')); return true; }
  let confirmed = false;
  try { const r = await api('/api/connect/logout', { method: 'POST', body: {}, token: s.token, timeout: 8000 }); confirmed = (r.status >= 200 && r.status < 300) || r.status === 401; } catch { /* local-only logout */ }
  forgetToken(s.token);
  if (confirmed) ui.success(tr('loggedOut'));
  else ui.warn(tr('loggedOutLocal'));
  return confirmed;
}

function whoami() {
  const email = currentEmail();
  console.log(email ? tr('whoami', { email: printable(email) }) : tr('whoamiNone'));
}

/** Aggiunge un'attività all'account, se collegato. Non blocca e non fa mai fallire il comando. */
function record(a, m) {
  const s = readState();
  if (!s.token || process.env.VAULT_NO_ACTIVITY === '1') return Promise.resolve();
  return api('/api/connect/activity', { method: 'POST', body: m ? { a, m } : { a }, token: s.token, timeout: 4000 })
    .then((r) => { if (r.status === 401) forgetToken(s.token); })
    .catch(() => {});
}

/* ---------------------------------------------------------------- dashboard nel terminale */

const ESC = /\x1b\[[0-9;]*m/g;
const visible = (s) => s.replace(ESC, '').length;
const pad = (s, n) => s + ' '.repeat(Math.max(0, n - visible(s)));
const color256 = (code, text) => (process.env.NO_COLOR ? text : `\x1b[38;5;${code}m${text}\x1b[0m`);
const num = (n) => new Intl.NumberFormat(lang() === 'it' ? 'it-IT' : 'en-GB').format(n);
const dateLong = (ms) => new Intl.DateTimeFormat(lang() === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ms));
function ago(ms) {
  const rtf = new Intl.RelativeTimeFormat(lang() === 'it' ? 'it' : 'en', { numeric: 'auto' });
  const diff = (ms - Date.now()) / 1000;
  for (const [unit, sec] of [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
    if (Math.abs(diff) >= sec) return rtf.format(Math.round(diff / sec), unit);
  }
  return null;
}

function box(lines) {
  const width = Math.max(...lines.map(visible)) + 2;
  const g = (s) => ui.c('gray', s);
  console.log(g(`  ╭${'─'.repeat(width)}╮`));
  for (const l of lines) console.log(`  ${g('│')} ${pad(l, width - 1)}${g('│')}`);
  console.log(g(`  ╰${'─'.repeat(width)}╯`));
}
const section = (title) => { console.log(''); console.log(`  ${ui.c('bold', title.toUpperCase())}`); };
function bar(value, max, width = 24) {
  const full = Number.isFinite(value / max) && max > 0 ? Math.max(0, Math.min(width, Math.round((value / max) * width))) : 0;
  return color256(33, '█'.repeat(full)) + ui.c('gray', '░'.repeat(width - full));
}

const HEAT = [238, 22, 28, 34, 46];
function heatmap(days, weeks = 20) {
  const tz = -new Date().getTimezoneOffset();
  const key = (d) => new Date(d.getTime() + tz * 60000).toISOString().slice(0, 10);
  const today = new Date();
  const mondayOffset = (today.getDay() + 6) % 7;
  const start = new Date(today.getTime() - (mondayOffset + (weeks - 1) * 7) * 86400000);
  const max = Math.max(1, ...Object.values(days || {}));
  const level = (n) => (n <= 0 ? 0 : Math.min(4, 1 + Math.floor(((n - 1) / max) * 4)));
  const labels = tr('days');
  for (let row = 0; row < 7; row++) {
    let line = `  ${ui.c('gray', pad(labels[row] || '', 4))}`;
    for (let col = 0; col < weeks; col++) {
      const d = new Date(start.getTime() + (col * 7 + row) * 86400000);
      if (d > today) { line += '  '; continue; }
      const n = days?.[key(d)] || 0;
      line += color256(HEAT[level(n)], n ? '■ ' : '· ');
    }
    console.log(line);
  }
  console.log(`  ${' '.repeat(4)}${ui.c('gray', tr('less'))} ${HEAT.map((c, i) => color256(c, i ? '■' : '·')).join(' ')} ${ui.c('gray', tr('more'))}`);
}

function render(acc) {
  const u = acc.user;
  const badges = [u.emailVerified ? ui.c('green', `✓ ${tr('verified')}`) : ui.c('yellow', tr('unverified'))];
  badges.push(ui.c('green', `✓ ${u.authenticatorApp ? tr('twoFactorApp') : tr('twoFactorEmail')}`));
  if (u.google) badges.push(tr('google'));
  const head = [ui.c('bold', printable(u.name || u.email)), printable(u.email), badges.join(ui.c('gray', '  ·  '))];
  if (u.createdAt) head.push(ui.c('gray', tr('memberSince', { date: dateLong(u.createdAt) })));
  console.log('');
  box(head);

  const a = acc.activity;
  section(tr('activity'));
  const cell = (label, value) => `${ui.c('gray', label)} ${ui.c('bold', num(value))}`;
  console.log(`  ${[cell(tr('today'), a.today), cell(tr('week'), a.week), cell(tr('month'), a.month), cell(tr('total'), a.totals.all)].join(ui.c('gray', '   ·   '))}`);
  console.log(`  ${a.streak > 1 ? tr('streak', { n: a.streak, best: a.bestStreak }) : a.streak === 1 ? tr('streakOne', { best: a.bestStreak }) : ui.c('gray', tr('streakNone'))}`);
  console.log('');
  const rows = [[tr('created'), a.totals.create], [tr('opened'), a.totals.open], [tr('keys'), a.totals.keys]];
  const maxRow = Math.max(...rows.map((r) => r[1]));
  const labelW = Math.max(...rows.map((r) => r[0].length)) + 2;
  for (const [label, value] of rows) console.log(`  ${pad(label, labelW)}${bar(value, maxRow)} ${num(value)}`);

  if (a.totals.create > 0) {
    section(tr('kinds'));
    const kinds = [[tr('kindStd'), a.modes.std], [tr('kindPq'), a.modes.pq], [tr('kindCore'), a.modes.core], [tr('kindText'), a.modes.text]];
    const maxK = Math.max(...kinds.map((k) => k[1]));
    const kW = Math.max(...kinds.map((k) => k[0].length)) + 2;
    for (const [label, value] of kinds) console.log(`  ${pad(label, kW)}${bar(value, maxK, 18)} ${num(value)}`);
  }

  const weeks = Math.max(8, Math.min(26, Math.floor(((process.stdout.columns || 80) - 10) / 2)));
  section(tr('weeks', { n: weeks }));
  heatmap(a.days, weeks);

  if (acc.progress) {
    console.log('');
    console.log(`  ${ui.c('magenta', '◆')} ${tr('level', { level: acc.progress.level, xp: num(acc.progress.xp), goals: acc.progress.goals })}`);
  }

  section(tr('apps'));
  const clients = tr('clients');
  for (const app of acc.apps || []) {
    const when = app.lastUsedAt ? (ago(app.lastUsedAt) ? tr('usedAgo', { when: ago(app.lastUsedAt) }) : tr('usedNow')) : tr('neverUsed');
    const name = clients[app.client] || app.client;
    const dot = app.current ? ui.c('green', '●') : ui.c('gray', '○');
    console.log(`  ${dot} ${ui.c('bold', printable(name))}${app.label ? ui.c('gray', ` · ${printable(app.label)}`) : ''}${app.current ? ui.c('green', ` · ${tr('thisApp')}`) : ''}${ui.c('gray', ` · ${when}`)}`);
  }
  if (acc.browserSessions) console.log(ui.c('gray', `  ${tr('sessions', { n: acc.browserSessions })}`));
  console.log('');
  console.log(ui.c('gray', `  ${tr('fullDashboard', { url: `${SITE}/dashboard` })}`));
}

/** Legge l'account dal sito. null se non collegato (o collegamento tolto). */
async function fetchAccount({ quiet = false } = {}) {
  const s = readState();
  if (!s.token) { if (!quiet) ui.info(tr('notConnected')); return null; }
  let r;
  try {
    r = await api(`/api/connect/account?tz=${-new Date().getTimezoneOffset()}`, { token: s.token });
  } catch (err) {
    ui.error(tr('offline', { message: err.message }));
    return null;
  }
  if (r.status === 401) { forgetToken(s.token); ui.warn(tr('expired')); return null; }
  if (r.status !== 200 || !r.json?.user) { ui.error(tr('offline', { message: `HTTP ${r.status}` })); return null; }
  const current = readState();
  if (current.token === s.token && (r.json.user.email !== s.email || (r.json.user.name || '') !== (s.name || ''))) writeState({ ...current, email: r.json.user.email, name: r.json.user.name || '' });
  return r.json;
}

async function showAccount() {
  if (!readState().token) {
    ui.info(tr('notConnected'));
    console.log(ui.c('gray', `  vault login   ·   vault signup`));
    return false;
  }
  if (process.stdout.isTTY) console.log(ui.c('gray', `  ${tr('loading')}`));
  const acc = await fetchAccount();
  if (!acc) return false;
  render(acc);
  return true;
}

/** Menu Account della modalità interattiva. */
async function accountMenu() {
  while (true) {
    if (!currentEmail()) {
      const choice = await ui.selectMenu(tr('menuTitle'), [
        { label: tr('menuSignIn'), value: 'in', hint: tr('menuSignInHint') },
        { label: tr('menuSignUp'), value: 'up' },
        { label: tr('menuBack'), value: 'back' },
      ]);
      if (choice === 'back') return;
      if (!(await login({ mode: choice === 'up' ? 'signup' : 'signin' }))) continue;
    }
    await showAccount();
    if (!currentEmail()) continue;
    const choice = await ui.selectMenu(tr('menuTitle'), [
      { label: tr('menuRefresh'), value: 'refresh' },
      { label: tr('menuWeb'), value: 'web' },
      { label: tr('menuLogout'), value: 'logout' },
      { label: tr('menuBack'), value: 'back' },
    ]);
    if (choice === 'back') return;
    if (choice === 'web') openBrowser(`${SITE}/dashboard`);
    if (choice === 'logout') { await logout(); return; }
  }
}

const menuEntry = () => {
  const email = currentEmail();
  return { label: tr('menuEntry'), hint: email ? tr('menuEntryHintIn', { email }) : tr('menuEntryHintOut') };
};

/** Suggerimento di accedere: al massimo una volta a settimana, solo in un terminale vero e se non disattivato. */
function maybeHint() {
  if (!process.stdout.isTTY || process.env.CI) return;
  const s = readState();
  if (s.token || s.hints === false) return;
  if (s.hintAt && Date.now() - s.hintAt < HINT_EVERY_MS) return;
  console.log('');
  console.log(`  ${ui.c('cyan', '›')} ${tr('hint')}`);
  console.log(ui.c('gray', `    ${tr('hintOff')}`));
  try { writeState({ ...s, hintAt: Date.now() }); } catch { /* cartella non scrivibile: pazienza */ }
}

function setHints(on) {
  writeState({ ...readState(), hints: !!on, hintAt: 0 });
  ui.success(tr('hintsNow', { state: tr(on ? 'on' : 'off') }));
}

module.exports = { login, logout, whoami, record, fetchAccount, showAccount, accountMenu, menuEntry, maybeHint, setHints, currentEmail, SITE, FILE, _internal: { render, readState, writeState } };
