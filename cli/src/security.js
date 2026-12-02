'use strict';
// Livelli di sicurezza selezionabili per la cifratura di un vault.
// Piu' alte le iterazioni PBKDF2, piu' lento (e costoso) e' un attacco a forza
// bruta sulla password — ma anche piu' lenta la cifratura/decifratura stessa.
// Il livello scelto viene salvato DENTRO al file .vault (campo "iterations"),
// quindi ogni vault resta apribile anche se in futuro cambi il default:
// la decifratura legge sempre le iterazioni del file, non quelle correnti.
//
// Gli id ('standard' / 'alta' / 'massima') sono stabili e non localizzati:
// sono scritti dentro ai file .vault esistenti (campo "securityLevel") e
// usati come valore di --security, quindi cambiarli romperebbe sia i vault
// gia' creati sia gli script esistenti. Label e descrizione mostrate
// all'utente sono invece localizzate (vedi i18n.js); ALIASES accetta anche
// le parole inglesi equivalenti in input, cosi' un utente anglofono non e'
// costretto a digitare un termine italiano sulla riga di comando.
const { t } = require('./i18n');

const LEVEL_IDS = ['standard', 'alta', 'massima'];
const ITERATIONS = { standard: 250000, alta: 600000, massima: 1200000 };
const ALIASES = {
  standard: 'standard',
  alta: 'alta', high: 'alta',
  massima: 'massima', maximum: 'massima', max: 'massima',
};

const DEFAULT_LEVEL = 'standard';

function buildLevel(id) {
  return {
    id,
    label: t(`security.${id}.label`),
    description: t(`security.${id}.description`),
    iterations: ITERATIONS[id],
    keyLength: 256,
  };
}

function listLevels() {
  return LEVEL_IDS.map(buildLevel);
}

function getLevel(idOrLabel) {
  if (!idOrLabel) return buildLevel(DEFAULT_LEVEL);
  const key = String(idOrLabel).trim().toLowerCase();
  const id = ALIASES[key] || LEVEL_IDS.find((levelId) => buildLevel(levelId).label.toLowerCase() === key);
  if (!id) {
    throw new Error(t('security.unknownLevel', { input: idOrLabel, valid: LEVEL_IDS.join(', ') }));
  }
  return buildLevel(id);
}

// Dato un numero di iterazioni salvato in un vecchio .vault, prova a capire
// a quale livello corrisponde (solo per scopi informativi in "vault info").
function levelFromIterations(iterations) {
  const id = LEVEL_IDS.find((levelId) => ITERATIONS[levelId] === iterations);
  return id ? buildLevel(id).label : t('security.customLevel', { iterations });
}

module.exports = { DEFAULT_LEVEL, listLevels, getLevel, levelFromIterations };
