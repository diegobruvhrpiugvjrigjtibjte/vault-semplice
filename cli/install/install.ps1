# Installa (o aggiorna) Vault CLI su Windows:
#   scarica install.ps1, leggilo, poi: powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
# - Il pacchetto contiene gia' le dipendenze: niente npm, niente download da altri siti.
# - Se Node.js 22+ non c'e', scarica la versione LTS ufficiale da nodejs.org (controllando lo SHA-256)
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
$allowDev = $env:VAULT_CLI_ALLOW_DEV_SOURCE -eq '1'
if (-not $allowDev -and ($baseUrl -ne 'https://vaultsemplice.com/download' -or $nodeDist -ne 'https://nodejs.org/dist')) { throw 'Origine non autorizzata' }
New-Item -ItemType Directory -Path $appDir -Force | Out-Null
if ((Get-Item -LiteralPath $appDir -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Directory applicazione reparse point' }
$lock = Join-Path $appDir '.install-lock'
New-Item -ItemType Directory -Path $lock -ErrorAction Stop | Out-Null
$tmp = Join-Path $appDir ('.update-' + [guid]::NewGuid().ToString('N'))
$backup = Join-Path $tmp 'backup'
$old = @()
$new = @()
$committed = $false
try {
New-Item -ItemType Directory -Path $backup -Force | Out-Null

function Stop-Install($msg) {
    Write-Host "Errore: $msg" -ForegroundColor Red
    throw "Installazione di Vault CLI interrotta."
}
function Get-File($url, $out) {
    $uri = [Uri]$url
    if ($allowDev -and $uri.Scheme -eq 'file') { Copy-Item -LiteralPath $uri.LocalPath -Destination $out; return }
    if ($uri.Scheme -ne 'https') { throw 'HTTPS required' }
    # Do not silently follow redirects to a different origin.
    Invoke-WebRequest -Uri $url -OutFile $out -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 300
}
function Test-Node($exe) {
    if (-not $exe -or -not (Test-Path $exe)) { return $false }
    try { & $exe -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" 2>$null | Out-Null; return ($LASTEXITCODE -eq 0) } catch { return $false }
}

Write-Host "--- Installazione Vault CLI ---" -ForegroundColor Cyan

# Se la sessione e' dentro la cartella dell'app, usciamo: Windows non sposta una cartella in uso.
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
    Write-Host "Node.js 22 o piu' recente non trovato: scarico la versione LTS ufficiale da nodejs.org..."
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64" -or $env:PROCESSOR_ARCHITEW6432 -eq "ARM64") { "arm64" } elseif ([Environment]::Is64BitOperatingSystem) { "x64" } else { "x86" }
    try {
        Get-File "$nodeDist/index.json" (Join-Path $tmp "index.json")
        $lts = (Get-Content (Join-Path $tmp "index.json") -Raw | ConvertFrom-Json) | Where-Object { $_.lts -and $_.version -match '^v[0-9]+\.[0-9]+\.[0-9]+$' -and [int]($_.version.Substring(1).Split('.')[0]) -ge 22 } | Select-Object -First 1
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
    if (-not (Test-Node (Join-Path $inner.FullName 'node.exe'))) { Stop-Install "Node non avviabile" }
    if (Test-Path -LiteralPath $runtimeDir) { Move-Item -LiteralPath $runtimeDir -Destination (Join-Path $backup 'runtime'); $old += 'runtime' }
    $new += 'runtime'
    Move-Item -LiteralPath $inner.FullName -Destination $runtimeDir
    $nodeExe = Join-Path $runtimeDir "node.exe"
    if (-not (Test-Node $nodeExe)) { Stop-Install "Node.js scaricato non parte su questo computer." }
    Write-Host "Node.js $version installato in $runtimeDir (verificato con SHA-256)." -ForegroundColor Green
}

# ---------- Vault CLI ----------
Write-Host "Download di Vault CLI..."
$zipPath = Join-Path $tmp "cli.zip"
try { Get-File $zipUrl $zipPath; if (-not $env:VAULT_CLI_EXPECTED_SHA256) { Get-File "$zipUrl.sha256" (Join-Path $tmp "cli.sha256") } } catch { Stop-Install "impossibile scaricare Vault CLI. Controlla la connessione." }
$expectedHash = if ($env:VAULT_CLI_EXPECTED_SHA256) { $env:VAULT_CLI_EXPECTED_SHA256 } else { ((Get-Content (Join-Path $tmp "cli.sha256") -Raw).Trim() -split "\s+")[0] }
if ($expectedHash -notmatch '^[0-9a-fA-F]{64}$' -or $expectedHash.ToLower() -ne (Get-FileHash $zipPath -Algorithm SHA256).Hash.ToLower()) {
    Stop-Install "l'hash SHA-256 del pacchetto non corrisponde: il download e' corrotto o alterato."
}
Write-Host "Integrita' verificata (SHA-256, non firma digitale)." -ForegroundColor Green

$pkgDir = Join-Path $tmp "pkg"
$program = @('bin','src','node_modules','testdata','package.json','package-lock.json','README.md','README.it.md','start.sh','start.bat','PRIVACY.md','CHANGELOG.md','LICENSE','PERMISSIONS.md','COMMERCIAL.md','install')
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($zipPath)
try {
    $seen = @{}
    foreach ($entry in $archive.Entries) {
        $name = $entry.FullName.Replace('\','/').TrimEnd('/')
        if (-not $name -or $name -notmatch '^[-A-Za-z0-9._@+/ '']+$' -or $name.StartsWith('/') -or $name.Contains('//')) { throw 'Percorso ZIP non valido' }
        $parts = $name.Split('/')
        foreach ($part in $parts) {
            if ($part -eq '.' -or $part -eq '..' -or $part.EndsWith('.') -or $part.EndsWith(' ') -or $part -match '^(CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(\.|$)') { throw 'Nome ZIP non valido' }
        }
        if ($program -notcontains $parts[0] -or $seen.ContainsKey($name)) { throw 'Percorso ZIP non previsto o duplicato' }
        $seen[$name] = $true
        $kind = ($entry.ExternalAttributes -shr 16) -band 0xF000
        if ($kind -notin @(0,0x4000,0x8000) -or ($entry.ExternalAttributes -band 0x400)) { throw 'Tipo speciale ZIP' }
    }
} finally { $archive.Dispose() }
Expand-Archive -LiteralPath $zipPath -DestinationPath $pkgDir
if (Get-ChildItem -LiteralPath $pkgDir -Force -Recurse | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint } | Select-Object -First 1) { throw 'Reparse point nel pacchetto' }
if (-not (Test-Path -LiteralPath (Join-Path $pkgDir "bin\vault.js") -PathType Leaf)) { Stop-Install "pacchetto non valido." }
& $nodeExe (Join-Path $pkgDir "bin\vault.js") --version | Out-Null
if ($LASTEXITCODE -ne 0) { Stop-Install "la nuova versione non parte." }
foreach ($item in $program) {
    $p = Join-Path $appDir $item
    if (Test-Path -LiteralPath $p) {
        Move-Item -LiteralPath $p -Destination (Join-Path $backup $item)
        $old += $item
    }
    $source = Join-Path $pkgDir $item
    if (Test-Path -LiteralPath $source) {
        $new += $item
        Move-Item -LiteralPath $source -Destination $p
    }
}
& $nodeExe (Join-Path $appDir "bin\vault.js") --version | Out-Null
if ($LASTEXITCODE -ne 0) { Stop-Install "verifica dopo aggiornamento fallita" }
$committed = $true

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
if (Test-Path -LiteralPath $launcher) {
    if ((Get-Item -LiteralPath $launcher -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Launcher reparse point rifiutato' }
    if (-not (Select-String -LiteralPath $launcher -SimpleMatch 'scritto da install.ps1' -Quiet)) { throw 'Launcher esistente non gestito' }
}
$tempLauncher = Join-Path $tmp 'vault.cmd'
[System.IO.File]::WriteAllText($tempLauncher, $cmd + "`r`n", [System.Text.Encoding]::ASCII)
Move-Item -LiteralPath $tempLauncher -Destination $launcher -Force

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
if ($LASTEXITCODE -ne 0) { throw "Launcher non avviabile" }
Set-Location $env:USERPROFILE
Write-Host "Vault CLI $version installata." -ForegroundColor Green
Write-Host "Scrivi: vault start"

} finally {
    $rollbackFailed = $false
    if (-not $committed) {
        foreach ($item in $new) {
            try { Remove-Item -LiteralPath (Join-Path $appDir $item) -Recurse -Force -ErrorAction Stop } catch { if (Test-Path -LiteralPath (Join-Path $appDir $item)) { $rollbackFailed = $true } }
        }
        foreach ($item in $old) {
            try { Move-Item -LiteralPath (Join-Path $backup $item) -Destination (Join-Path $appDir $item) -ErrorAction Stop } catch { $rollbackFailed = $true }
        }
    }
    if ($rollbackFailed) { Write-Warning "Ripristino incompleto: conserva $backup" }
    else { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $lock -Force -ErrorAction SilentlyContinue
}
