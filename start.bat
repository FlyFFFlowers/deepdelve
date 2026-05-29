@echo off
title DeepDelve - Dev Server
cd /d "%~dp0"

echo ============================================
echo   DeepDelve - AI Research Assistant
echo ============================================

set "OLLAMA_EXE=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
if not exist "%OLLAMA_EXE%" set "OLLAMA_EXE=C:\Program Files\Ollama\ollama.exe"

echo.
echo [1/3] Checking .env configuration...
if not exist "apps\api\.env" (
  echo [!] apps\api\.env not found, creating from template...
  (
    echo PORT=3001
    echo OPENAI_API_KEY=sk-your-key-here
    echo LLM_BASE_URL=https://api.openai.com/v1
    echo SEARCH_ENGINE=bing
  ) > apps\api\.env
)
if not exist "apps\web\.env.local" (
  echo [!] apps\web\.env.local not found, creating...
  echo NEXT_PUBLIC_API_URL=http://localhost:3001 > apps\web\.env.local
)

echo [2/3] Installing dependencies...
if not exist "node_modules" (
  call pnpm install
  if errorlevel 1 goto :error
) else (
  echo Dependencies already installed.
)

echo [*] Checking Ollama service...
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { Invoke-RestMethod -Method Get -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2 ^| Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  if exist "%OLLAMA_EXE%" (
    echo [*] Starting Ollama service...
    start "Ollama" /min "%OLLAMA_EXE%" serve
    powershell -NoProfile -ExecutionPolicy Bypass -Command "$ready = $false; for ($i = 0; $i -lt 10; $i++) { try { Invoke-RestMethod -Method Get -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2 ^| Out-Null; $ready = $true; break } catch { Start-Sleep -Seconds 1 } }; if (-not $ready) { exit 1 }"
    if errorlevel 1 (
      echo [!] Ollama did not become ready in time. RAG may use fallback embeddings.
    ) else (
      echo [*] Ollama service is ready.
    )
  ) else (
    echo [!] Ollama is not installed. RAG will fall back to local embeddings.
  )
) else (
  echo [*] Ollama is already running.
)

echo [3/3] Starting servers...
echo.
echo   API  Server: http://localhost:3001
echo   Web  Server: http://localhost:3000
echo.
echo   Press Ctrl+C to stop both servers
echo ============================================
echo.

start "API Server" cmd /k "cd /d %CD% && pnpm --filter @deepdelve/api dev"
start "Web Server" cmd /k "cd /d %CD% && pnpm --filter web dev"

echo Servers started! Opening browser...
timeout /t 3 /nobreak >nul
start http://localhost:3000

pause >nul
goto :eof

:error
echo.
echo [!] Startup aborted. See the error above.
pause
