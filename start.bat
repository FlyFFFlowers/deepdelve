@echo off
title DeepDelve - Dev Server
cd /d "%~dp0"

echo ============================================
echo   DeepDelve - AI Research Assistant
echo ============================================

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
call pnpm install --silent 2>nul

echo [3/3] Starting servers...
echo.
echo   API  Server: http://localhost:3001
echo   Web  Server: http://localhost:3000
echo.
echo   Press Ctrl+C to stop both servers
echo ============================================
echo.

start "API Server" cmd /c "cd /d %CD%\apps\api && npx tsx src/index.ts"
start "Web Server" cmd /c "cd /d %CD%\apps\web && npx next dev -p 3000"

echo Servers started! Opening browser...
timeout /t 3 /nobreak >nul
start http://localhost:3000

pause >nul
