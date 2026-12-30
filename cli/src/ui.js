'use strict';
const readline = require('node:readline');
const { t } = require('./i18n');
const { printable } = require('./safe');
let figlet = null;
try { figlet = require('figlet'); } catch { /* logo interno se figlet manca */ }

// Colori ANSI semplici, nessuna dipendenza esterna (funzionano su tutti i
// terminali moderni, Windows Terminal incluso da Win10 in poi).
const colors = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  gray: '\x1b[90m',
};

function c(color, text) {
  if (process.env.NO_COLOR) return text;
  return `${colors[color] || ''}${text}${colors.reset}`;
}

function printBanner(subtitle) {
  console.log('');
  const big = figlet ? figlet.textSync('VAULT', { font: 'ANSI Shadow' }) : '██╗   ██╗ █████╗ ██╗   ██╗██╗  ████████╗\n██║   ██║██╔══██╗██║   ██║██║  ╚══██╔══╝\n╚██╗ ██╔╝███████║██║   ██║██║     ██║\n ╚████╔╝ ██╔══██║██║   ██║██║     ██║\n  ╚██╔╝  ██║  ██║╚██████╔╝███████╗██║\n   ╚═╝   ╚═╝  ╚═╝ ╚═════╝ ╚══════╝╚═╝';
  const small = figlet ? figlet.textSync('SEMPLICE', { font: 'Small' }) : 'S E M P L I C E';
  big.split('\n').forEach((line) => console.log(c('cyan', line)));
  small.split('\n').forEach((line) => console.log(c('bold', c('green', line))));
  console.log(c('gray', `  ${printable(subtitle || t('banner.subtitle'))}`));
  console.log('');
}

function printDivider() {
  console.log(c('gray', '\u2500'.repeat(50)));
}

/** Chiede una riga di testo normale (visibile) da terminale. */
function ask(question, defaultValue) {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const suffix = defaultValue ? c('gray', ` (${printable(defaultValue)})`) : '';
    let answered = false;
    rl.once('close', () => { if (!answered) reject(new Error(t('prompt.cancelled'))); });
    rl.once('SIGINT', () => rl.close());
    rl.once('error', (err) => { reject(err); rl.close(); });
    rl.question(`${printable(question)}${suffix}: `, (answer) => {
      answered = true;
      resolve(answer.trim() || defaultValue || '');
      rl.close();
    });
  });
}

/** Chiede conferma sì/no. Ritorna un booleano. */
async function confirm(question, defaultYes = true) {
  const hint = defaultYes ? t('prompt.yesNoDefaultYes') : t('prompt.yesNoDefaultNo');
  const answer = (await ask(`${question} [${hint}]`)).toLowerCase();
  if (!answer) return defaultYes;
  // Accepts both languages' affirmative answer regardless of the current
  // CLI language ("s" for "si"/it, "y" for "yes"/en), so switching languages
  // never silently flips what a leftover muscle-memory keystroke means.
  return ['s', 'si', 'sì', 'y', 'yes'].includes(answer);
}

/**
 * Menu numerato semplice: mostra le opzioni, l'utente digita il numero.
 * options: [{ label, value, hint? }]
 */
async function selectMenu(title, options) {
  console.log('');
  if (title) console.log(c('bold', printable(title)));
  options.forEach((opt, i) => {
    const hint = opt.hint ? c('gray', `  \u2014 ${printable(opt.hint)}`) : '';
    console.log(`  ${c('cyan', String(i + 1))}. ${printable(opt.label)}${hint}`);
  });
  console.log('');

  while (true) {
    const raw = await ask(t('prompt.chooseOption'));
    const idx = Number(raw) - 1;
    if (Number.isInteger(idx) && idx >= 0 && idx < options.length) {
      return options[idx].value;
    }
    console.log(c('red', t('prompt.invalidChoice')));
  }
}

function success(msg) {
  console.log(c('green', `\u2713 ${printable(msg)}`));
}
function error(msg) {
  console.error(c('red', `\u2717 ${printable(msg)}`));
}
function info(msg) {
  console.log(c('blue', `\u2139 ${printable(msg)}`));
}
function warn(msg) {
  console.log(c('yellow', `\u26A0 ${printable(msg)}`));
}

module.exports = { c, colors, printBanner, printDivider, ask, confirm, selectMenu, success, error, info, warn };
