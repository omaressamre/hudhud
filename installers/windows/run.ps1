# Hudhud-Setup.exe starts this hidden: it runs install.ps1 and, whatever happens, leaves "<status>.exit"
# so the setup window knows the script has ended (even if it stopped without writing its status).
param([string]$StatusFile)
$code = 1
try {
    & (Join-Path $PSScriptRoot 'install.ps1') -StatusFile $StatusFile
    $code = $LASTEXITCODE
} catch {
    try { [IO.File]::WriteAllText($StatusFile, "state=error`r`nerror=" + ($_.Exception.Message -replace '[^\x20-\x7E]', '?'), [Text.Encoding]::ASCII) } catch {}
} finally {
    [IO.File]::WriteAllText("$StatusFile.exit", "$code", [Text.Encoding]::ASCII)
}
