'use strict';
const { t } = require('./i18n');

// Testo arrivato da una pipe oltre la prima riga: serve alle richieste successive
// (es. password e conferma passate insieme a uno script).
let pending = '';

/** Tasti speciali e "incolla protetto" dei terminali: non fanno parte della password. */
const ESCAPES = /\x1b(?:\[[0-?]*[ -/]*[@-~]|O[ -~]|[ -~])?/g;

/**
 * Chiede una password da terminale senza mostrarla (mascherata con *).
 * Non usa readline: con un terminale vero readline riscrive sullo schermo i caratteri digitati.
 */
function promptPassword(question) {
  question = question || t('action.password');
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const tty = Boolean(stdin.isTTY);
    let value = '';
    let done = false;

    process.stdout.write(question);

    const stop = () => {
      done = true;
      if (tty && stdin.setRawMode) stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
      stdin.removeListener('end', onEnd);
      process.stdout.write('\n');
    };
    const finish = () => { stop(); resolve(value); };

    const feed = (text) => {
      const chars = [...(tty ? text.replace(ESCAPES, '') : text)];
      for (let i = 0; i < chars.length; i += 1) {
        const char = chars[i];
        if (char === '\r' || char === '\n' || (tty && char === '\u0004')) {
          if (!tty) {
            if (char === '\r' && chars[i + 1] === '\n') i += 1;
            pending = chars.slice(i + 1).join('');
          }
          finish();
          return;
        }
        if (tty && char === '\u0003') { // Ctrl+C
          stop();
          reject(new Error(t('prompt.cancelled')));
          process.exit(1);
          return;
        }
        if (tty && (char === '\u007f' || char === '\b')) { // Backspace
          if (value.length > 0) {
            value = [...value].slice(0, -1).join('');
            process.stdout.write('\b \b');
          }
          continue;
        }
        if (tty && char < ' ') continue;
        value += char;
        if (tty) process.stdout.write('*');
      }
    };
    const onData = (chunk) => { if (!done) feed(chunk.toString()); };
    const onEnd = () => { if (!done) finish(); };

    if (pending) {
      const text = pending;
      pending = '';
      feed(text);
      if (done) return;
    }
    if (tty && stdin.setRawMode) stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.on('data', onData);
    stdin.on('end', onEnd);
    if (stdin.readableEnded) { onEnd(); return; }
    stdin.resume();
  });
}

module.exports = { promptPassword };
