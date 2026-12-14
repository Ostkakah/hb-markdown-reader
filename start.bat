@echo off
rem ---------------------------------------------------------------
rem  md-reader - local Markdown reader launcher
rem  NOTE: keep this file ASCII-only. cmd.exe parses .bat files with
rem        the system code page, so non-ASCII text here gets mangled
rem        and breaks the command parsing.
rem ---------------------------------------------------------------
setlocal
chcp 65001 >nul 2>&1
title md-reader - Markdown Reader
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo   [ERROR] Node.js not found.
  echo   Please install Node.js 18+ from https://nodejs.org/
  echo.
  pause
  exit /b 1
)

echo.
echo   Starting md-reader ...
echo   The browser will open automatically.
echo   Close this window to stop the service.
echo.

rem  The browser is opened by server.js once the port is ready,
rem  avoiding a "page opens before server is up" race.
node server.js %*

if errorlevel 1 (
  echo.
  echo   [HINT] Service exited with an error.
  echo   If the port is busy, try another one:
  echo      set MD_READER_PORT=4174 ^&^& start.bat
  echo.
  pause
)
endlocal
