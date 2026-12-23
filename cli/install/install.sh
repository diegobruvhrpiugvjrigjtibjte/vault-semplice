#!/bin/bash
# Installa (o aggiorna) Vault CLI su macOS e Linux:
#   curl -fsSL https://vaultsemplice.com/download/install.sh | bash
# Serve solo curl e tar, che ci sono già su macOS e su Linux.
# - Il pacchetto contiene già le dipendenze: niente npm, niente download da altri siti.
# - Se Node.js 18+ non c'è, scarica la versione LTS ufficiale da nodejs.org (controllando lo SHA-256)
#   e la tiene in ~/.vault-cli/runtime, solo per Vault CLI.
# - Niente sudo: il comando "vault" va in ~/.local/bin.
# - Aggiornando, l'accesso all'account e le impostazioni in ~/.vault-cli restano.
set -euo pipefail

BASE_URL="${VAULT_CLI_BASE_URL:-https://vaultsemplice.com/download}"
PKG_URL="$BASE_URL/vault-cli-aggiornato.tar.gz"
NODE_DIST="${VAULT_CLI_NODE_DIST:-https://nodejs.org/dist}"
APP_DIR="$HOME/.vault-cli"
RUNTIME_DIR="$APP_DIR/runtime"
BIN_DIR="$HOME/.local/bin"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/vault-cli.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

say()  { printf '%s\n' "$*"; }
fail() { printf 'Errore: %s\n' "$*" >&2; exit 1; }

say "--- Installazione Vault CLI ---"

# Se una corsa precedente ha lasciato la shell dentro la cartella dell'app, usciamo.
case "$PWD" in "$APP_DIR"*) cd "$HOME" ;; esac

command -v curl >/dev/null 2>&1 || fail "manca curl."
command -v tar  >/dev/null 2>&1 || fail "manca tar."

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | awk '{print $1}'
  else openssl dgst -sha256 "$1" | awk '{print $NF}'
  fi
}

download() { curl -fsSL --retry 3 --connect-timeout 20 "$1" -o "$2"; }

# ---------- Node.js ----------
node_ok() { [ -x "$1" ] && "$1" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' >/dev/null 2>&1; }

NODE_BIN=""
if [ -z "${VAULT_CLI_FORCE_RUNTIME:-}" ] && command -v node >/dev/null 2>&1 && node_ok "$(command -v node)"; then
  NODE_BIN="$(command -v node)"
  say "Node.js trovato: $("$NODE_BIN" -v)"
elif node_ok "$RUNTIME_DIR/bin/node"; then
  NODE_BIN="$RUNTIME_DIR/bin/node"
  say "Node.js di Vault CLI già presente: $("$NODE_BIN" -v)"
else
  say "Node.js 18 o più recente non trovato: scarico la versione LTS ufficiale da nodejs.org..."
  case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux)  os=linux ;;
    *) fail "sistema non supportato ($(uname -s)). Installa Node.js 18+ da https://nodejs.org e rilancia questo comando." ;;
  esac
  case "$(uname -m)" in
    x86_64|amd64)  arch=x64 ;;
    arm64|aarch64) arch=arm64 ;;
    armv7l)        arch=armv7l ;;
    *) fail "processore non supportato ($(uname -m)). Installa Node.js 18+ da https://nodejs.org e rilancia questo comando." ;;
  esac
  if [ "$os" = linux ] && [ -e /etc/alpine-release ]; then
    fail "su Alpine Linux Node.js ufficiale non funziona: installalo con 'apk add nodejs' e rilancia questo comando."
  fi
  download "$NODE_DIST/index.json" "$TMP/index.json" || fail "impossibile raggiungere nodejs.org."
  # Ultima versione di ogni serie LTS, dalla più recente (l'elenco di nodejs.org va dalla più recente alla più vecchia).
  # awk legge tutto l'elenco: "head" chiuderebbe la pipe prima e con pipefail lo script si fermerebbe.
  candidates="$(tr '{' '\n' < "$TMP/index.json" | awk '
    /"lts":"[A-Za-z]/ {
      if (match($0, /"version":"v[0-9]+\.[0-9]+\.[0-9]+"/)) {
        v = substr($0, RSTART + 11, RLENGTH - 12); split(v, p, ".");
        major = substr(p[1], 2) + 0
        if (major >= 18 && !(major in seen) && n < 3) { seen[major] = 1; n++; print v }
      }
    }')"
  [ -n "$candidates" ] || fail "non riesco a leggere le versioni LTS di Node.js."
  # Le LTS più recenti richiedono librerie di sistema (es. libatomic) che nei Linux minimi possono mancare:
  # se una versione non parte si prova la serie LTS precedente.
  why=""
  for version in $candidates; do
    file="node-$version-$os-$arch.tar.gz"
    download "$NODE_DIST/$version/SHASUMS256.txt" "$TMP/SHASUMS256.txt" || fail "impossibile scaricare l'elenco degli hash di Node.js."
    expected="$(awk -v f="$file" '$2 == f {print $1}' "$TMP/SHASUMS256.txt")"
    [ -n "$expected" ] || { why="Node.js $version non esiste per $os-$arch"; continue; }
    download "$NODE_DIST/$version/$file" "$TMP/$file" || fail "impossibile scaricare Node.js."
    [ "$(sha256_of "$TMP/$file")" = "$expected" ] || fail "l'hash di Node.js scaricato non corrisponde: installazione interrotta."
    rm -rf "$TMP/node"; mkdir -p "$TMP/node"
    tar -xzf "$TMP/$file" -C "$TMP/node" --strip-components 1
    rm -f "$TMP/$file"
    if node_ok "$TMP/node/bin/node"; then why=""; break; fi
    why="$("$TMP/node/bin/node" -v 2>&1 || true)"
    say "Node.js $version non parte su questo computer ($why): provo la serie LTS precedente..."
  done
  if [ -n "$why" ]; then
    case "$why" in
      *libatomic*) fail "a Node.js manca la libreria di sistema libatomic. Installala (Debian/Ubuntu: sudo apt install libatomic1, Fedora: sudo dnf install libatomic) e rilancia questo comando." ;;
      *) fail "Node.js scaricato non parte su questo computer: $why" ;;
    esac
  fi
  rm -rf "$RUNTIME_DIR"
  mkdir -p "$APP_DIR"
  mv "$TMP/node" "$RUNTIME_DIR"
  NODE_BIN="$RUNTIME_DIR/bin/node"
  say "Node.js $version installato in $RUNTIME_DIR (verificato con SHA-256)."
fi

# ---------- Vault CLI ----------
say "Download di Vault CLI..."
download "$PKG_URL" "$TMP/cli.tar.gz" || fail "impossibile scaricare Vault CLI. Controlla la connessione."
if download "$PKG_URL.sha256" "$TMP/cli.sha256"; then
  expected="$(awk '{print $1}' "$TMP/cli.sha256")"
  [ -n "$expected" ] && [ "$(sha256_of "$TMP/cli.tar.gz")" = "$expected" ] || fail "l'hash SHA-256 del pacchetto non corrisponde: il download è corrotto o alterato."
  say "Integrità verificata (SHA-256)."
else
  fail "impossibile scaricare l'hash del pacchetto ($PKG_URL.sha256)."
fi

mkdir -p "$TMP/pkg"
tar -xzf "$TMP/cli.tar.gz" -C "$TMP/pkg"
[ -f "$TMP/pkg/vault-cli/bin/vault.js" ] || fail "pacchetto non valido."
"$NODE_BIN" "$TMP/pkg/vault-cli/bin/vault.js" --version >/dev/null || fail "la nuova versione non parte: la vecchia resta installata."

# Sostituisce solo i file del programma: account.json, impostazioni e runtime/ restano.
mkdir -p "$APP_DIR"
for item in bin src node_modules testdata package.json package-lock.json README.md start.sh start.bat; do
  rm -rf "${APP_DIR:?}/$item"
done
for item in "$TMP/pkg/vault-cli/"* "$TMP/pkg/vault-cli/".[!.]*; do
  [ -e "$item" ] && mv "$item" "$APP_DIR/"
done
chmod 755 "$APP_DIR/bin/vault.js" "$APP_DIR/start.sh" 2>/dev/null || true

# ---------- Comando "vault" ----------
mkdir -p "$BIN_DIR"
LAUNCHER="$BIN_DIR/vault"
cat > "$LAUNCHER" <<EOF
#!/bin/sh
# Avvio di Vault CLI (scritto da install.sh). Usa il Node.js di Vault CLI se c'è, altrimenti quello del sistema.
if [ -x "$RUNTIME_DIR/bin/node" ]; then exec "$RUNTIME_DIR/bin/node" "$APP_DIR/bin/vault.js" "\$@"; fi
exec node "$APP_DIR/bin/vault.js" "\$@"
EOF
chmod 755 "$LAUNCHER"

# ~/.local/bin nel PATH dei terminali nuovi (solo se non c'è già).
PATH_LINE='export PATH="$HOME/.local/bin:$PATH"'
added=""
case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *)
    case "$(basename "${SHELL:-}")" in
      zsh)  rcs="$HOME/.zshrc" ;;
      bash) if [ "$(uname -s)" = Darwin ]; then rcs="$HOME/.bash_profile"; else rcs="$HOME/.bashrc"; fi ;;
      *)    rcs="$HOME/.profile" ;;
    esac
    for rc in $rcs; do
      if ! grep -qs '\.local/bin' "$rc"; then
        printf '\n# Vault CLI\n%s\n' "$PATH_LINE" >> "$rc"
        added="$rc"
      fi
    done
    ;;
esac

VERSION="$("$LAUNCHER" --version)"
say "Vault CLI $VERSION installata."
if command -v vault >/dev/null 2>&1 && [ "$(command -v vault)" != "$LAUNCHER" ]; then
  say "Nota: il comando 'vault' del terminale è $(command -v vault) (installazione precedente con npm link): continua a funzionare con la nuova versione."
fi
case ":$PATH:" in
  *":$BIN_DIR:"*) say "Scrivi: vault start" ;;
  *)
    if [ -n "$added" ]; then say "Apri un nuovo terminale e scrivi: vault start  (aggiunto ~/.local/bin al PATH in $added)"
    else say "Apri un nuovo terminale e scrivi: vault start"; fi
    say "Oppure subito: $LAUNCHER start"
    ;;
esac
cd "$HOME"
