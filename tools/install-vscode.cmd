@echo off
rem Python 3 is called "python" on Windows(!), but so is the Windows app-store
rem launcher shim for Python. So, first test for the presence of py.exe and
rem try to run it.

set "script_path=%~dp0install-vscode.py"
where.exe "py.exe" > NUL

if %ERRORLEVEL% EQU 0 (
    py -3 "%script_path%" %*
) else (
    python "%script_path%" %*
    if %ERRORLEVEL% EQU 9009 (
        echo "py.exe not found. Please disable the Windows App store shim and install Python 3.9 or later from python.org"
    )
)
