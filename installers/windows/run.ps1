# Hudhud-Setup.exe starts this hidden: it runs install.ps1 and, whatever happens, leaves "<status>.exit"
# so the setup window knows the script has ended (even if it stopped without writing its status).
param([string]$StatusFile)
# started from PowerShell 7 (or with its paths in the environment), Windows PowerShell can't find
# its own modules (Get-FileHash, Expand-Archive…): give it back its usual module folders
if ($PSVersionTable.PSEdition -ne 'Core') {
    $env:PSModulePath = (@([Environment]::GetFolderPath('MyDocuments') + '\WindowsPowerShell\Modules',
        "$env:ProgramFiles\WindowsPowerShell\Modules",
        "$env:SystemRoot\system32\WindowsPowerShell\v1.0\Modules") -join ';')
}
$code = 1
try {
    & (Join-Path $PSScriptRoot 'install.ps1') -StatusFile $StatusFile
    $code = $LASTEXITCODE
} catch {
    try { [IO.File]::WriteAllText($StatusFile, "state=error`r`nerror=" + ($_.Exception.Message -replace '[^\x20-\x7E]', '?'), [Text.Encoding]::ASCII) } catch {}
} finally {
    [IO.File]::WriteAllText("$StatusFile.exit", "$code", [Text.Encoding]::ASCII)
}
