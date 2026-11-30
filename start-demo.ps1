# Usage: .\start-demo.ps1               (board on 8000)
#        .\start-demo.ps1 -ApiPort 8010 (board started with -Port 8010)
param([int]$ApiPort = 8000)
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$py = Join-Path $root "backend\.venv\Scripts\python.exe"
if (-not (Test-Path $py)) { $py = "python" }
& $py -c "import fastapi, uvicorn, httpx" 2>$null
if ($LASTEXITCODE -ne 0) { & $py -m pip install -q -r (Join-Path $root "demo\requirements.txt") }
$env:MODELOPS_URL = "http://localhost:$ApiPort"
& $py (Join-Path $root "demo\run_all.py")
