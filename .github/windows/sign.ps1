# Firma un file di Windows (exe) con un certificato di firma del codice in formato PFX.
# Uso: sign.ps1 PERCORSO_FILE
# Variabili: WINDOWS_CERT_PFX_BASE64 (il .pfx in base64) e WINDOWS_CERT_PASSWORD.
param([Parameter(Mandatory = $true)][string]$File)
$ErrorActionPreference = 'Stop'

$signtool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\signtool.exe" |
    Sort-Object FullName | Select-Object -Last 1
if (-not $signtool) { throw 'signtool.exe non trovato (Windows SDK)' }

$pfx = Join-Path $env:RUNNER_TEMP 'codesign.pfx'
try {
    [IO.File]::WriteAllBytes($pfx, [Convert]::FromBase64String($env:WINDOWS_CERT_PFX_BASE64))
    & $signtool.FullName sign /f $pfx /p $env:WINDOWS_CERT_PASSWORD /fd SHA256 `
        /tr http://timestamp.digicert.com /td SHA256 /d 'Loglem' $File
    if ($LASTEXITCODE -ne 0) { throw "signtool ha fallito ($LASTEXITCODE)" }
    & $signtool.FullName verify /pa $File
    if ($LASTEXITCODE -ne 0) { throw "La firma di $File non risulta valida" }
}
finally {
    Remove-Item $pfx -Force -ErrorAction SilentlyContinue
}
