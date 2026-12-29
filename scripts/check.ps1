<#
.SYNOPSIS
    Run the same checks as CI: lint, types, tests and build.
.PARAMETER E2E
    Also run the Playwright tests in the installed copy of Chrome.
#>
param([switch] $E2E)

. "$PSScriptRoot\common.ps1"
Assert-Setup
if (-not (Test-Path (Join-Path $Backend '.venv\Scripts\ruff.exe'))) {
    throw 'Development tools are missing. Run .\scripts\setup.ps1 -Dev first.'
}

Invoke-Checked $Backend $VenvPython @('-m', 'ruff', 'check', '.')
Invoke-Checked $Backend $VenvPython @('-m', 'ruff', 'format', '--check', '.')
Invoke-Checked $Backend $VenvPython @('-m', 'mypy')
Invoke-Checked $Backend $VenvPython @('-m', 'pytest')
Invoke-Checked $Frontend 'npm.cmd' @('run', 'lint')
Invoke-Checked $Frontend 'npm.cmd' @('run', 'typecheck')
Invoke-Checked $Frontend 'npm.cmd' @('test')
Invoke-Checked $Frontend 'npm.cmd' @('run', 'build')

if ($E2E) {
    $previous = $env:PLAYWRIGHT_CHANNEL
    if (-not $previous) { $env:PLAYWRIGHT_CHANNEL = 'chrome' }
    try { Invoke-Checked $Frontend 'npm.cmd' @('run', 'test:e2e') }
    finally { $env:PLAYWRIGHT_CHANNEL = $previous }
}

Write-Host 'All checks passed.' -ForegroundColor Green
