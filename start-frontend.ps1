# Usage: .\start-frontend.ps1               (backend on 8000)
#        .\start-frontend.ps1 -ApiPort 8010 (backend started with -Port 8010)
param([int]$ApiPort = 8000)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "frontend")
if (-not (Test-Path "node_modules")) { npm install }
$env:API_PORT = "$ApiPort"
Write-Host "Frontend -> backend at http://localhost:$ApiPort" -ForegroundColor Cyan
npm run dev
