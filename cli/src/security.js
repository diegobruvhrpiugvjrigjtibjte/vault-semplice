'use strict';
// Livelli di sicurezza dei vault con password (formati 3/4: Argon2id + AES-256-GCM).
// I parametri vengono dal motore comune (engine.cjs), quindi sono identici a quelli
// del sito e delle app: la memoria resta sempre a 64 MiB, cosi' anche un telefono
// apre i vault di qualsiasi livello; cambia il numero di passaggi.
// I parametri sono autenticati; nel formato 4 il nome del livello è nei metadati cifrati. Ogni vault
// resta apribile anche se un giorno cambiano i valori predefiniti.
//
// Gli id ('standard' / 'alta' / 'massima') sono stabili e non localizzati: stanno
// dentro i file .vault (campo "securityLevel") e sono il valore di --security.
// ALIASES accetta anche le parole inglesi.
const { t, localeNumber } = require('./i18n');
const { SECURITY_LEVELS } = require('./crypto');

const LEVEL_IDS = ['standard', 'alta', 'massima'];
// Iterazioni PBKDF2 dei vault di formato 2 creati dalla CLI 2.x (solo per "vault info").
const LEGACY_ITERATIONS = { standard: 250000, alta: 600000, massima: 1200000 };
const ALIASES = {
  standard: 'standard',
  alta: 'alta', high: 'alta',
  massima: 'massima', maximum: 'massima', max: 'massima',
};

const DEFAULT_LEVEL = 'standard';

function argon2Summary(argon2) {
  return t('security.argon2Format', { mib: Math.round(argon2.memorySize / 1024), passes: argon2.iterations });
}

function buildLevel(id) {
  const argon2 = { ...SECURITY_LEVELS[id] };
  return {
    id,
    label: t(`security.${id}.label`),
    description: t(`security.${id}.description`),
    argon2,
    summary: argon2Summary(argon2),
  };
}

function listLevels() {
  return LEVEL_IDS.map(buildLevel);
}

function getLevel(idOrLabel) {
  if (!idOrLabel) return buildLevel(DEFAULT_LEVEL);
  const key = String(idOrLabel).trim().toLowerCase();
  const id = (Object.hasOwn(ALIASES, key) ? ALIASES[key] : undefined) || LEVEL_IDS.find((levelId) => buildLevel(levelId).label.toLowerCase() === key);
  if (!id) {
    throw new Error(t('security.unknownLevel', { input: idOrLabel, valid: LEVEL_IDS.join(', ') }));
  }
  return buildLevel(id);
}

// Dato un numero di iterazioni PBKDF2 salvato in un vecchio .vault, prova a capire
// a quale livello corrisponde (solo per scopi informativi in "vault info").
function levelFromIterations(iterations) {
  const value = Number(iterations || 250000);
  const id = LEVEL_IDS.find((levelId) => LEGACY_ITERATIONS[levelId] === value);
  return id ? buildLevel(id).label : t('security.customLevel', { iterations: localeNumber(value) });
}

/** Testo dell'algoritmo per qualsiasi vault con password (metadati da crypto.vaultMeta). */
function algorithmText(meta) {
  if (meta.formatVersion >= 3) return t('action.algorithmFormatV3', { kdf: argon2Summary(meta.argon2) });
  return t('action.algorithmFormat', { bits: meta.keyLength || 256, iterations: localeNumber(Number(meta.iterations || 250000)) });
}

function levelLabel(meta) {
  if (meta.formatVersion >= 3) return getLevel(meta.securityLevel).label;
  return levelFromIterations(meta.iterations);
}

module.exports = { DEFAULT_LEVEL, listLevels, getLevel, levelFromIterations, algorithmText, levelLabel, argon2Summary };
