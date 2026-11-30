# Usage: .\start-backend.ps1            (port 8000)
#        .\start-backend.ps1 -Port 8010 (if 8000 is busy; then run .\start-frontend.ps1 -ApiPort 8010 and .\start-demo.ps1 -ApiPort 8010)
param([int]$Port = 8000)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "backend")
if (-not (Test-Path ".venv")) { python -m venv .venv }
& .\.venv\Scripts\python.exe -m pip install -q -r requirements.txt
if (-not (Test-Path ".env") -and (Test-Path ".env.example")) { Copy-Item ".env.example" ".env" }
Write-Host "Backend: http://localhost:$Port  (docs at /docs). Needs MongoDB on localhost:27017." -ForegroundColor Cyan
& .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port $Port
