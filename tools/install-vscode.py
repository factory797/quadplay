"""Install the pyxlscript extension for VS Code.

The installer runs from the tools directory of a quadplay folder, which is the folder that the extension's
pyxlscript.quadplayFolder setting points at. Run it through the install-vscode launcher beside it.
"""

# Python standard library
import json, shutil, subprocess, sys, tempfile, zipfile
from pathlib import Path
from typing import Callable

TOOLS = Path(__file__).resolve().parent
EXTENSION_ARCHIVE = TOOLS / 'vscode-pyxlscript.vsix'
PACKAGE_ENTRY = 'extension/package.json'
SETTING = 'pyxlscript.quadplayFolder'

# Text that identifies the line that Node prints after a deprecation warning, and that the filter drops with the warning
TRACE_DEPRECATION_HINT = '--trace-deprecation'

# Shell convention for an executable that the PATH does not hold
NOT_FOUND_STATUS = 127
NOT_FOUND_MESSAGE = 'The code command of VS Code is not on the PATH. In VS Code, run "Shell Command: Install \'code\' command in PATH" and run this installer again.\n'

# The next action that makes an installed extension live in a window that is already open
RELOAD_MESSAGE = 'Reload any open VS Code window for the install to take effect.\n'

Run = Callable[[list[str]], 'tuple[int, str]']


def copy_archive(source: Path, destination: Path, folder: Path) -> None:
    """Write source at destination with the quadplay folder setting defaulted to folder."""
    with zipfile.ZipFile(source) as before, zipfile.ZipFile(destination, 'w') as after:
        for entry in before.infolist():
            data = before.read(entry.filename)
            if entry.filename == PACKAGE_ENTRY:
                package = json.loads(data.decode('utf-8'))
                package['contributes']['configuration']['properties'][SETTING]['default'] = str(folder)
                data = (json.dumps(package, indent=4, ensure_ascii=False) + '\n').encode('utf-8')
            after.writestr(entry, data)


def filter_output(text: str) -> str:
    """Return text without each DEP0169 warning line and the trace-deprecation hint directly after it."""
    kept_line_list = []
    skip_hint = False
    for line in text.splitlines(keepends=True):
        if skip_hint and TRACE_DEPRECATION_HINT in line:
            skip_hint = False
            continue
        skip_hint = False
        if 'DEP0169' in line:
            skip_hint = True
            continue
        kept_line_list.append(line)
    return ''.join(kept_line_list)


def run_code(command: list[str]) -> tuple[int, str]:
    """Run command with its executable resolved through PATH; return the status and the output."""
    executable = shutil.which(command[0])
    if executable is None:
        return NOT_FOUND_STATUS, NOT_FOUND_MESSAGE
    # Merge the streams at the pipe, so the output keeps the order that the command wrote it in
    done = subprocess.run([executable, *command[1:]], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    return done.returncode, done.stdout


def install(source: Path, folder: Path, run: Run = run_code) -> int:
    """Install a copy of source against folder; return the status of the command."""
    with tempfile.TemporaryDirectory() as directory:
        copy = Path(directory) / source.name
        copy_archive(source, copy, folder)
        status, output = run(['code', '--install-extension', str(copy)])
        sys.stdout.write(filter_output(output))
        if status == 0:
            sys.stdout.write(RELOAD_MESSAGE)
    return status


def main() -> int:
    """Install the extension in the quadplay folder of this script."""
    return install(EXTENSION_ARCHIVE, TOOLS.parent)


if __name__ == '__main__':
    sys.exit(main())
