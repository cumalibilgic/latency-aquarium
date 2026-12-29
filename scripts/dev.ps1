<#
.SYNOPSIS
    Run the backend and the Vite dev server with hot reload on http://127.0.0.1:5180
#>
. "$PSScriptRoot\common.ps1"
Assert-Setup

$server = Start-Process $VenvPython -ArgumentList '-m', 'latency_aquarium' `
    -WorkingDirectory $Backend -NoNewWindow -PassThru
Push-Location $Frontend
try {
    & npm.cmd run dev
}
finally {
    Pop-Location
    if (-not $server.HasExited) { Stop-Process -Id $server.Id }
}
