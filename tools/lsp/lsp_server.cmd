@echo off
rem Pyxlscript language server for Windows: speaks LSP over standard input and output and exits with the server's status.
rem Runs the server's scripts, in order, on the vendored centroid. lsp_server_main.js is the entry script and comes last.
setlocal
set "lsp=%~dp0"
call "%lsp%..\vendor\centroid\centroid.cmd" ^
    "%lsp%node_api.js" ^
    "%lsp%browser_globals.js" ^
    "%lsp%..\..\console\WorkJSON.js" ^
    "%lsp%..\..\console\vendor\vectorify.js" ^
    "%lsp%..\..\console\quadplay-load.js" ^
    "%lsp%..\..\console\pyxlscript-compiler.js" ^
    "%lsp%..\..\console\game-json-checks.js" ^
    "%lsp%api_index.js" ^
    "%lsp%calls.js" ^
    "%lsp%definitions.js" ^
    "%lsp%game_files.js" ^
    "%lsp%protocol.js" ^
    "%lsp%paths.js" ^
    "%lsp%lsp_server.js" ^
    "%lsp%compile.js" ^
    "%lsp%assist.js" ^
    "%lsp%navigate.js" ^
    "%lsp%lsp_server_main.js" ^
    -- %*
exit /b %errorlevel%
