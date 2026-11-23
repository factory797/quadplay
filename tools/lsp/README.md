# Pyxlscript language server

A language server for Pyxlscript. It speaks LSP over standard input and output and serves diagnostics, completion, hover, signature help, definition, references, rename, and document symbols for the games that contain the open files.

## Modules

- `protocol.js`: JSON-RPC 2.0 over LSP framing, UTF-8 coding without TextEncoder, and a handler table that maps method names to functions.
- `lsp_server.js`: the server state, the method table, lifecycle, document sync, and the helpers that the other modules share.
- `compile.js`: diagnostics. It compiles the game of each open file and publishes the errors.
- `definitions.js`: the scanner of the names that a game declares, and the finder of the uses of a name. It masks strings and comments and tolerates lines that do not compile.
- `navigate.js`: definition, references, rename, and document symbols over the scan records of a game's files.
- `assist.js`: completion, hover, and signature help.
- `calls.js`: finds the call that is open at a position, for signature help and object-argument fields.
- `api_index.js`: the index of API names, signatures, and descriptions, read from `doc/api.md.html` and `doc/manual.md.html`.
- `game_files.js`: loads a game.json and its scripts, with the URL helpers of `console/quadplay-load.js`.
- `paths.js`: path and file URI helpers.
- `lsp_server_main.js`: the entry script. It serves standard input and output with a new server and exits when input ends.

## Helper scripts

- `browser_globals.js`: defines the browser globals that the compiler scripts read, for a global that lacks them.
- `node_api.js`: the file system functions of the Node API subset that the server uses.
- `script_closure.py`: lists the scripts that a JavaScript file needs, from its `/// <reference path="..." />` lines.
- `print_api_index.js`: prints the manual's API index as JSON, for `_dev/update_ide_plugins.py`.

## Launch

`tools/lsp/lsp_server` (macOS and Linux) and `tools/lsp/lsp_server.cmd` (Windows) run the vendored `tools/vendor/centroid/centroid` with every script in load order, ending with `lsp_server_main.js`. `lsp_server` takes `--engine ENGINE` as its first arguments and passes it to centroid, which otherwise picks the first available engine.

## Tests

`_dev/makeTest lsp` runs the language server self-test in `lsp_server.test.py`, then each `tools/lsp/*.test.js` on the closure of the scripts that it references. `lsp_server.test.py` is one standalone file that drives the server through `tools/lsp/lsp_server`.

