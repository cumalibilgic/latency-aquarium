<#
.SYNOPSIS
    Install pinned dependencies and build the interface.
.DESCRIPTION
    Everything is installed inside this folder. Administrator rights are not needed.
.PARAMETER Dev
    Also install the test and lint tools.
#>
param([switch] $Dev)

. "$PSScriptRoot\common.ps1"

function Find-Python {
    # The py launcher first: "python" may be the Microsoft Store placeholder.
    $check = 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)'
    foreach ($candidate in @(@('py', '-3'), @('python'))) {
        $command = $candidate[0]
        $prefix = @($candidate | Select-Object -Skip 1)
        if (-not (Get-Command $command -ErrorAction SilentlyContinue)) { continue }
        & $command @prefix -c $check
        if ($LASTEXITCODE -eq 0) { return , $candidate }
    }
    throw 'Python 3.11 or newer was not found. Install it from https://www.python.org/downloads/'
}

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw 'Node.js 22.12 or newer was not found. Install it from https://nodejs.org/'
}

if (-not (Test-Path $VenvPython)) {
    $python = Find-Python
    Write-Host 'Creating the Python environment...'
    $arguments = @($python | Select-Object -Skip 1) + @('-m', 'venv', '.venv')
    Invoke-Checked $Backend $python[0] $arguments
}

Write-Host 'Installing backend dependencies...'
$lock = if ($Dev) { 'requirements-dev.lock' } else { 'requirements.lock' }
Invoke-Checked $Backend $VenvPython @(
    '-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '--require-hashes', '-r', $lock
)

Write-Host 'Installing frontend dependencies...'
Invoke-Checked $Frontend 'npm.cmd' @('ci', '--no-fund', '--no-audit')

Write-Host 'Building the interface...'
Invoke-Checked $Frontend 'npm.cmd' @('run', 'build')

Write-Host ''
Write-Host 'Done. Start the app with .\scripts\start.ps1' -ForegroundColor Green
