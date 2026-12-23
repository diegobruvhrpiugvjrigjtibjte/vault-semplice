# Installa (o aggiorna) Vault CLI su Windows:
#   irm https://vaultsemplice.com/download/install.ps1 | iex
# - Il pacchetto contiene gia' le dipendenze: niente npm, niente download da altri siti.
# - Se Node.js 18+ non c'e', scarica la versione LTS ufficiale da nodejs.org (controllando lo SHA-256)
#   e la tiene in %USERPROFILE%\.vault-cli\runtime, solo per Vault CLI.
# - Niente diritti di amministratore: il comando "vault" e' %USERPROFILE%\.vault-cli\vault.cmd,
#   cartella aggiunta al PATH dell'utente.
# - Aggiornando, l'accesso all'account e le impostazioni in .vault-cli restano.
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"   # la barra di avanzamento rende Invoke-WebRequest lentissimo in PowerShell 5.1
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$baseUrl = if ($env:VAULT_CLI_BASE_URL) { $env:VAULT_CLI_BASE_URL } else { "https://vaultsemplice.com/download" }
$nodeDist = if ($env:VAULT_CLI_NODE_DIST) { $env:VAULT_CLI_NODE_DIST } else { "https://nodejs.org/dist" }
$zipUrl = "$baseUrl/vault-cli-aggiornato.zip"
$appDir = Join-Path $env:USERPROFILE ".vault-cli"
$runtimeDir = Join-Path $appDir "runtime"
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("vault-cli-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $tmp | Out-Null

function Stop-Install($msg) {
    Write-Host "Errore: $msg" -ForegroundColor Red
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
    Set-Location $env:USERPROFILE
    throw "Installazione di Vault CLI interrotta."
}
function Get-File($url, $out) {
    if ($url -like "file:*") { Copy-Item ([Uri]$url).LocalPath $out; return }
    Invoke-WebRequest -Uri $url -OutFile $out -UseBasicParsing
}
function Test-Node($exe) {
    if (-not $exe -or -not (Test-Path $exe)) { return $false }
    try { & $exe -e "process.exit(Number(process.versions.node.split('.')[0]) >= 18 ? 0 : 1)" 2>$null | Out-Null; return ($LASTEXITCODE -eq 0) } catch { return $false }
}

Write-Host "--- Installazione Vault CLI ---" -ForegroundColor Cyan

# "irm | iex" gira nella sessione dell'utente: se e' rimasta dentro la cartella dell'app, usciamo.
if ((Get-Location).Path -like "$appDir*") { Set-Location $env:USERPROFILE }

# ---------- Node.js ----------
$nodeExe = $null
$systemNode = (Get-Command node -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $env:VAULT_CLI_FORCE_RUNTIME -and (Test-Node $systemNode)) {
    $nodeExe = $systemNode
    Write-Host "Node.js trovato: $(& $nodeExe -v)"
} elseif (Test-Node (Join-Path $runtimeDir "node.exe")) {
    $nodeExe = Join-Path $runtimeDir "node.exe"
    Write-Host "Node.js di Vault CLI gia' presente: $(& $nodeExe -v)"
} else {
    Write-Host "Node.js 18 o piu' recente non trovato: scarico la versione LTS ufficiale da nodejs.org..."
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64" -or $env:PROCESSOR_ARCHITEW6432 -eq "ARM64") { "arm64" } elseif ([Environment]::Is64BitOperatingSystem) { "x64" } else { "x86" }
    try {
        Get-File "$nodeDist/index.json" (Join-Path $tmp "index.json")
        $lts = (Get-Content (Join-Path $tmp "index.json") -Raw | ConvertFrom-Json) | Where-Object { $_.lts } | Select-Object -First 1
        $version = $lts.version
        $file = "node-$version-win-$arch.zip"
        Get-File "$nodeDist/$version/SHASUMS256.txt" (Join-Path $tmp "SHASUMS256.txt")
    } catch { Stop-Install "impossibile raggiungere nodejs.org." }
    $expected = (Get-Content (Join-Path $tmp "SHASUMS256.txt") | Where-Object { $_ -match "\s$([regex]::Escape($file))$" } | Select-Object -First 1) -replace "\s.*$", ""
    if (-not $expected) { Stop-Install "Node.js $version non esiste per Windows $arch." }
    $nodeZip = Join-Path $tmp $file
    try { Get-File "$nodeDist/$version/$file" $nodeZip } catch { Stop-Install "impossibile scaricare Node.js." }
    if ((Get-FileHash $nodeZip -Algorithm SHA256).Hash.ToLower() -ne $expected.ToLower()) { Stop-Install "l'hash di Node.js scaricato non corrisponde: installazione interrotta." }
    Expand-Archive -Path $nodeZip -DestinationPath (Join-Path $tmp "node") -Force
    $inner = Get-ChildItem (Join-Path $tmp "node") -Directory | Select-Object -First 1
    New-Item -ItemType Directory -Path $appDir -Force | Out-Null
    if (Test-Path $runtimeDir) { Remove-Item $runtimeDir -Recurse -Force }
    Move-Item $inner.FullName $runtimeDir
    $nodeExe = Join-Path $runtimeDir "node.exe"
    if (-not (Test-Node $nodeExe)) { Stop-Install "Node.js scaricato non parte su questo computer." }
    Write-Host "Node.js $version installato in $runtimeDir (verificato con SHA-256)." -ForegroundColor Green
}

# ---------- Vault CLI ----------
Write-Host "Download di Vault CLI..."
$zipPath = Join-Path $tmp "cli.zip"
try { Get-File $zipUrl $zipPath; Get-File "$zipUrl.sha256" (Join-Path $tmp "cli.sha256") } catch { Stop-Install "impossibile scaricare Vault CLI. Controlla la connessione." }
$expectedHash = ((Get-Content (Join-Path $tmp "cli.sha256") -Raw).Trim() -split "\s+")[0]
if (-not $expectedHash -or $expectedHash.ToLower() -ne (Get-FileHash $zipPath -Algorithm SHA256).Hash.ToLower()) {
    Stop-Install "l'hash SHA-256 del pacchetto non corrisponde: il download e' corrotto o alterato."
}
Write-Host "Integrita' verificata (SHA-256)." -ForegroundColor Green

$pkgDir = Join-Path $tmp "pkg"
Expand-Archive -Path $zipPath -DestinationPath $pkgDir -Force
if (-not (Test-Path (Join-Path $pkgDir "bin\vault.js"))) { Stop-Install "pacchetto non valido." }
& $nodeExe (Join-Path $pkgDir "bin\vault.js") --version | Out-Null
if ($LASTEXITCODE -ne 0) { Stop-Install "la nuova versione non parte: la vecchia resta installata." }

# Sostituisce solo i file del programma: account.json, impostazioni e runtime\ restano.
New-Item -ItemType Directory -Path $appDir -Force | Out-Null
foreach ($item in "bin", "src", "node_modules", "testdata", "package.json", "package-lock.json", "README.md", "start.sh", "start.bat") {
    $p = Join-Path $appDir $item
    if (Test-Path $p) {
        try { Remove-Item $p -Recurse -Force } catch { Stop-Install "non riesco a sostituire $p. Chiudi i terminali che usano Vault CLI e riprova." }
    }
}
Get-ChildItem $pkgDir -Force | ForEach-Object { Move-Item $_.FullName $appDir }

# ---------- Comando "vault" ----------
$launcher = Join-Path $appDir "vault.cmd"
$cmd = @(
    '@echo off',
    "rem Avvio di Vault CLI (scritto da install.ps1). Usa il Node.js di Vault CLI se c'e', altrimenti quello del sistema.",
    'if exist "%~dp0runtime\node.exe" goto runtime',
    'node "%~dp0bin\vault.js" %*',
    'exit /b %errorlevel%',
    ':runtime',
    '"%~dp0runtime\node.exe" "%~dp0bin\vault.js" %*'
) -join "`r`n"
[System.IO.File]::WriteAllText($launcher, $cmd + "`r`n", [System.Text.Encoding]::ASCII)

# Cartella dell'app nel PATH dell'utente (per i terminali nuovi) e in quello di questa sessione.
if (-not $env:VAULT_CLI_NO_PATH) {
    $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
    $parts = @(); if ($userPath) { $parts = $userPath -split ";" | Where-Object { $_ } }
    if ($parts -notcontains $appDir) {
        [Environment]::SetEnvironmentVariable("Path", ((@($appDir) + $parts) -join ";"), "User")
    }
}
if (($env:Path -split ";") -notcontains $appDir) { $env:Path = "$appDir;$env:Path" }

$version = & $launcher --version
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
Set-Location $env:USERPROFILE
Write-Host "Vault CLI $version installata." -ForegroundColor Green
Write-Host "Scrivi: vault start"
