@echo off
cd /d "%~dp0"
echo Checking Python version...
python --version 2>NUL
py -3.12 --version 2>NUL
if %errorlevel% equ 0 (
    echo Found Python 3.12 via py launcher! Using that...
    set PYTHON_CMD=py -3.12
) else (
    echo Python 3.12 not found via 'py' launcher. Using default 'python'...
    set PYTHON_CMD=python
)

echo.
echo Installing dependencies using %PYTHON_CMD%...
%PYTHON_CMD% -m pip install --upgrade pip setuptools wheel

echo.
echo Installing libraries (pygame, numpy, etc)...
%PYTHON_CMD% -m pip install -r requirements.txt
if %errorlevel% equ 0 goto success

echo.
echo Standard install failed. Retrying with pre-release versions...
%PYTHON_CMD% -m pip install pygame --pre --only-binary=:all:
%PYTHON_CMD% -m pip install -r requirements.txt
if %errorlevel% equ 0 goto success

echo.
echo ================================================================
echo ERROR: Could not install dependencies.
echo ================================================================
echo Your current python command seems to be pointing to an incompatible version
echo or you are missing the C++ Build Tools.
echo.
echo Detected version:
%PYTHON_CMD% --version
echo.
echo Please ensure Python 3.12 is installed and added to PATH.
echo ================================================================
pause
exit /b

:success
echo Setup complete!
echo To run the app: python main.py
pause
