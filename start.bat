@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title TitledTracker - Chess.com Master Game Finder

echo ==========================================================
echo    ??  TitledTracker - Chess.com Titled Games Dashboard
echo ==========================================================
echo.

:: 1. Check if python is in PATH
where python >nul 2>nul
if %errorlevel% equ 0 (
    echo [Launcher] Starting local server using Python...
    python server.py
    goto end
)

:: 2. Check standard Python311 location
if exist "C:\Program Files\Python311\python.exe" (
    echo [Launcher] Starting local server using Python 3.11...
    "C:\Program Files\Python311\python.exe" server.py
    goto end
)

:: 3. Check if Node.js is available
where node >nul 2>nul
if %errorlevel% equ 0 (
    echo [Launcher] Starting local server using Node.js...
    node server.js --open
    goto end
)

:: 4. Fallback: Launch directly in default browser
echo [Launcher] Opening dashboard directly in your default browser...
start "" "%~dp0index.html"

:end
pause

