@echo off
cd /d "%~dp0"

REM Check for Python 3.12
py -3.12 --version 2>NUL
if %errorlevel% equ 0 (
    set PYTHON_CMD=py -3.12
) else (
    set PYTHON_CMD=python
)

echo Starting Visualizer with %PYTHON_CMD%...
%PYTHON_CMD% main.py
pause
