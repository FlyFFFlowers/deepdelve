param(
  [switch]$Install
)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  DeepDelve - AI Research Assistant" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan

# Check .env
if (-not (Test-Path "apps\api\.env")) {
  Write-Host "[!] Creating apps\api\.env from template..." -ForegroundColor Yellow
  @"
PORT=3001
OPENAI_API_KEY=sk-your-key-here
LLM_BASE_URL=https://api.openai.com/v1
SEARCH_ENGINE=bing
"@ | Out-File -FilePath "apps\api\.env" -Encoding utf8
}

if (-not (Test-Path "apps\web\.env.local")) {
  Write-Host "[!] Creating apps\web\.env.local..." -ForegroundColor Yellow
  "NEXT_PUBLIC_API_URL=http://localhost:3001" | Out-File -FilePath "apps\web\.env.local" -Encoding utf8
}

# Install if requested or missing
$needsInstall = $Install -or -not (Test-Path "node_modules")
if ($needsInstall) {
  Write-Host "[*] Installing dependencies..." -ForegroundColor Gray
  pnpm install
  if (-not $?) {
    throw "Dependency installation failed"
  }
}

# Start API
$apiJob = Start-Job -Name "API" -ScriptBlock {
  Set-Location $using:root
  pnpm --filter @deepdelve/api dev
}

# Start Web
$webJob = Start-Job -Name "Web" -ScriptBlock {
  Set-Location $using:root
  pnpm --filter web dev
}

Write-Host ""
Write-Host "  API  Server : http://localhost:3001" -ForegroundColor Green
Write-Host "  Web  Server : http://localhost:3000" -ForegroundColor Green
Write-Host ""
Write-Host "  Press Ctrl+C to stop both servers" -ForegroundColor Gray
Write-Host "============================================" -ForegroundColor Cyan

Start-Sleep -Seconds 2
Start-Process "http://localhost:3000"

try {
  while ($true) {
    Receive-Job -Name "API" -ErrorAction SilentlyContinue 2>$null | ForEach-Object { Write-Host "[API] $_" }
    Receive-Job -Name "Web" -ErrorAction SilentlyContinue 2>$null | ForEach-Object { Write-Host "[Web] $_" }
    Start-Sleep -Seconds 1
  }
} finally {
  Stop-Job -Name "API", "Web" -ErrorAction SilentlyContinue
  Remove-Job -Name "API", "Web" -ErrorAction SilentlyContinue
}
