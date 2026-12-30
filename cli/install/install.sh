#!/bin/bash
# Installa (o aggiorna) Vault CLI su macOS e Linux:
#   scarica e ispeziona install.sh, poi esegui bash install.sh
# Serve solo curl e tar, che ci sono già su macOS e su Linux.
# - Il pacchetto contiene già le dipendenze: niente npm, niente download da altri siti.
# - Se Node.js 22+ non c'è, scarica la versione LTS ufficiale da nodejs.org (controllando lo SHA-256)
#   e la tiene in ~/.vault-cli/runtime, solo per Vault CLI.
# - Niente sudo: il comando "vault" va in ~/.local/bin.
# - Aggiornando, l'accesso all'account e le impostazioni in ~/.vault-cli restano.
set -euo pipefail
umask 077

BASE_URL="${VAULT_CLI_BASE_URL:-https://vaultsemplice.com/download}"
PKG_URL="$BASE_URL/vault-cli-aggiornato.tar.gz"
NODE_DIST="${VAULT_CLI_NODE_DIST:-https://nodejs.org/dist}"
APP_DIR="$HOME/.vault-cli"
RUNTIME_DIR="$APP_DIR/runtime"
BIN_DIR="$HOME/.local/bin"
[ ! -L "$APP_DIR" ] || { echo "Directory applicazione simbolica rifiutata" >&2; exit 1; }
mkdir -p "$APP_DIR"
LOCK="$APP_DIR/.install-lock"
mkdir "$LOCK" || { echo "Installazione già in corso (o lock residuo)." >&2; exit 1; }
TMP=""
BACKUP=""
old=()
new=()
committed=0
cleanup() {
  local rc=$? item rollback_failed=0
  set +e
  # bash 3.2 (quello di macOS) tratta un array vuoto come variabile non definita: da qui la forma ${x[@]+...}
  if [ "$committed" = 0 ] && [ -n "$BACKUP" ]; then
    for item in ${new[@]+"${new[@]}"}; do rm -rf "$APP_DIR/$item" || rollback_failed=1; done
    for item in ${old[@]+"${old[@]}"}; do mv "$BACKUP/$item" "$APP_DIR/$item" || rollback_failed=1; done
  fi
  if [ "$rollback_failed" = 0 ]; then
    [ -z "$TMP" ] || rm -rf "$TMP"
  else
    printf 'Ripristino incompleto: conserva %s\n' "$BACKUP" >&2
  fi
  rmdir "$LOCK"
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
TMP="$(mktemp -d "$APP_DIR/.update.XXXXXX")"
BACKUP="$TMP/backup"
mkdir "$BACKUP"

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

# Override destinazioni solo per test locali espliciti.
protocols='=https'
if [ "${VAULT_CLI_ALLOW_DEV_SOURCE:-}" = 1 ]; then protocols='=https,file';
else
  [ "$BASE_URL" = https://vaultsemplice.com/download ] || fail "origine pacchetto non autorizzata"
  [ "$NODE_DIST" = https://nodejs.org/dist ] || fail "origine Node non autorizzata"
fi
download() { curl -fsSL --proto "$protocols" --proto-redir '=https' --retry 3 --connect-timeout 20 --max-time 300 "$1" -o "$2"; }
backup_item() {
  local item="$1"
  if [ -e "$APP_DIR/$item" ] || [ -L "$APP_DIR/$item" ]; then
    mv "$APP_DIR/$item" "$BACKUP/$item"
    old+=("$item")
  fi
}
publish_item() {
  local source="$1" item="$2"
  # Track before mv to handle an interrupted rename.
  new+=("$item")
  mv "$source" "$APP_DIR/$item"
}

# ---------- Node.js ----------
node_ok() { [ -x "$1" ] && "$1" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' >/dev/null 2>&1; }

NODE_BIN=""
if [ -z "${VAULT_CLI_FORCE_RUNTIME:-}" ] && command -v node >/dev/null 2>&1 && node_ok "$(command -v node)"; then
  NODE_BIN="$(command -v node)"
  say "Node.js trovato: $("$NODE_BIN" -v)"
elif node_ok "$RUNTIME_DIR/bin/node"; then
  NODE_BIN="$RUNTIME_DIR/bin/node"
  say "Node.js di Vault CLI già presente: $("$NODE_BIN" -v)"
else
  say "Node.js 22 o più recente non trovato: scarico la versione LTS ufficiale da nodejs.org..."
  case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux)  os=linux ;;
    *) fail "sistema non supportato ($(uname -s)). Installa Node.js 22+ da https://nodejs.org e rilancia questo comando." ;;
  esac
  case "$(uname -m)" in
    x86_64|amd64)  arch=x64 ;;
    arm64|aarch64) arch=arm64 ;;
    armv7l)        arch=armv7l ;;
    *) fail "processore non supportato ($(uname -m)). Installa Node.js 22+ da https://nodejs.org e rilancia questo comando." ;;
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
        if (major >= 22 && !(major in seen) && n < 3) { seen[major] = 1; n++; print v }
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
  backup_item runtime
  publish_item "$TMP/node" runtime
  NODE_BIN="$RUNTIME_DIR/bin/node"
  say "Node.js $version installato in $RUNTIME_DIR (verificato con SHA-256)."
fi

# ---------- Vault CLI ----------
say "Download di Vault CLI..."
download "$PKG_URL" "$TMP/cli.tar.gz" || fail "impossibile scaricare Vault CLI. Controlla la connessione."
if [ -n "${VAULT_CLI_EXPECTED_SHA256:-}" ]; then
  expected="$VAULT_CLI_EXPECTED_SHA256"
else
  download "$PKG_URL.sha256" "$TMP/cli.sha256" || fail "hash del pacchetto non disponibile"
  expected="$(awk 'NR == 1 {print $1}' "$TMP/cli.sha256")"
fi
[[ "$expected" =~ ^[0-9a-fA-F]{64}$ ]] || fail "hash non valido"
[ "$(sha256_of "$TMP/cli.tar.gz")" = "$(printf '%s' "$expected" | tr '[:upper:]' '[:lower:]')" ] || fail "hash del pacchetto non corrisponde"
say "Integrità verificata (SHA-256, non firma digitale)."

# Rifiuta tipi speciali e percorsi non previsti PRIMA di estrarre.
LC_ALL=C tar -tzf "$TMP/cli.tar.gz" > "$TMP/names"
LC_ALL=C tar -tvzf "$TMP/cli.tar.gz" > "$TMP/types"
[ -s "$TMP/names" ] || fail "archivio vuoto"
# Ammessi i caratteri normali (un font di figlet ha un apostrofo nel nome); mai barre rovesciate o caratteri di controllo.
if LC_ALL=C grep -Eq '[^ -~]|\\' "$TMP/names"; then fail "nome non valido nell'archivio"; fi
while IFS= read -r entry; do
  case "$entry" in vault-cli|vault-cli/*) ;; *) fail "percorso archivio non valido: $entry";; esac
  case "/$entry/" in */../*|*/./*|*//* ) fail "percorso ambiguo nell'archivio";; esac
done < <(sed 's:/$::' "$TMP/names")
while IFS= read -r entry; do
  case "$entry" in d*|-*) ;; *) fail "link o tipo speciale nell'archivio";; esac
done < "$TMP/types"
mkdir "$TMP/pkg"
tar -xzf "$TMP/cli.tar.gz" --no-same-owner --no-same-permissions -C "$TMP/pkg"
[ -f "$TMP/pkg/vault-cli/bin/vault.js" ] || fail "pacchetto non valido"
[ -z "$(find "$TMP/pkg" ! -type f ! -type d -print -quit)" ] || fail "tipo speciale estratto"
program=(bin src node_modules testdata package.json package-lock.json README.md README.it.md start.sh start.bat PRIVACY.md CHANGELOG.md LICENSE PERMISSIONS.md COMMERCIAL.md install)
for item in "$TMP/pkg/vault-cli/"* "$TMP/pkg/vault-cli/".[!.]* "$TMP/pkg/vault-cli/"..?*; do
  [ -e "$item" ] || continue
  name="${item##*/}"
  allowed=0
  for candidate in "${program[@]}"; do [ "$candidate" != "$name" ] || allowed=1; done
  [ "$allowed" = 1 ] || fail "file non previsto nel pacchetto: $name"
done
"$NODE_BIN" "$TMP/pkg/vault-cli/bin/vault.js" --version >/dev/null || fail "nuova versione non avviabile"
for item in "${program[@]}"; do
  backup_item "$item"
  if [ -e "$TMP/pkg/vault-cli/$item" ]; then publish_item "$TMP/pkg/vault-cli/$item" "$item"; fi
done
chmod 755 "$APP_DIR/bin/vault.js" "$APP_DIR/start.sh" 2>/dev/null || true
"$NODE_BIN" "$APP_DIR/bin/vault.js" --version >/dev/null || fail "verifica dopo aggiornamento fallita"
committed=1

# ---------- Comando "vault" ----------
mkdir -p "$BIN_DIR"
LAUNCHER="$BIN_DIR/vault"
[ ! -L "$LAUNCHER" ] || fail "launcher simbolico esistente"
if [ -e "$LAUNCHER" ] && ! grep -Fq 'scritto da install.sh' "$LAUNCHER"; then fail "launcher estraneo: $LAUNCHER"; fi
cat > "$TMP/vault-launcher" <<'EOF'
#!/bin/sh
# Avvio di Vault CLI (scritto da install.sh). Usa il Node.js di Vault CLI se c'è, altrimenti quello del sistema.
if [ -x "$HOME/.vault-cli/runtime/bin/node" ] && "$HOME/.vault-cli/runtime/bin/node" -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)' >/dev/null 2>&1; then
  exec "$HOME/.vault-cli/runtime/bin/node" "$HOME/.vault-cli/bin/vault.js" "$@"
fi
exec node "$HOME/.vault-cli/bin/vault.js" "$@"
EOF
chmod 755 "$TMP/vault-launcher"
mv "$TMP/vault-launcher" "$LAUNCHER"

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
    for rc in "$rcs"; do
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
