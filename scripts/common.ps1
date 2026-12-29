# Shared helpers. Dot-sourced by the other scripts.

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root 'backend'
$Frontend = Join-Path $Root 'frontend'
$VenvPython = Join-Path $Backend '.venv\Scripts\python.exe'

function Invoke-Checked {
    # Run a native command in a folder and stop the script if it fails.
    param(
        [Parameter(Mandatory)] [string] $Directory,
        [Parameter(Mandatory)] [string] $Command,
        [string[]] $Arguments = @()
    )
    Push-Location $Directory
    try {
        & $Command @Arguments
        if ($LASTEXITCODE -ne 0) {
            throw "'$Command $Arguments' failed with exit code $LASTEXITCODE."
        }
    }
    finally {
        Pop-Location
    }
}

function Assert-Setup {
    if (-not (Test-Path $VenvPython) -or -not (Test-Path (Join-Path $Frontend 'node_modules'))) {
        throw 'Dependencies are missing. Run .\scripts\setup.ps1 first.'
    }
}
