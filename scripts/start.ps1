<#
.SYNOPSIS
    Start Latency Aquarium and open it in the default browser.
.PARAMETER Port
    Port on 127.0.0.1 to listen on.
.PARAMETER NoBrowser
    Do not open a browser.
#>
param(
    [ValidateRange(1, 65535)] [int] $Port = 8765,
    [switch] $NoBrowser
)

. "$PSScriptRoot\common.ps1"
Assert-Setup

if (-not (Test-Path (Join-Path $Frontend 'dist\index.html'))) {
    Invoke-Checked $Frontend 'npm.cmd' @('run', 'build')
}

$url = "http://127.0.0.1:$Port"
$opener = $null
if (-not $NoBrowser) {
    # Open the page once the server answers; the server itself stays in this window.
    $opener = Start-Job -ArgumentList $url {
        param($url)
        foreach ($attempt in 1..60) {
            try {
                Invoke-WebRequest "$url/api/health" -UseBasicParsing -TimeoutSec 1 | Out-Null
                Start-Process $url
                return
            }
            catch { Start-Sleep -Milliseconds 250 }
        }
    }
}

$previous = $env:LATENCY_AQUARIUM_PORT
$env:LATENCY_AQUARIUM_PORT = $Port
Write-Host "Latency Aquarium: $url  (press Ctrl+C to stop)" -ForegroundColor Cyan
Push-Location $Backend
try {
    & $VenvPython -m latency_aquarium
}
finally {
    Pop-Location
    $env:LATENCY_AQUARIUM_PORT = $previous
    if ($opener) { Remove-Job $opener -Force }
}
