
// Entry script of the JavaScript language server, the last script that `tools/lsp/lsp_server` passes to centroid, after the
// scripts that it uses. Serves standard input and output with the handlers of a new server. Protocol.serve registers the input
// listeners; the process exits when input ends.

"use strict";
// This file is tools/lsp/lsp_server_main.js, two directories below the quadplay root
GameFiles.setQuadplayRoot(Paths.normalizePath(Paths.joinPath(Paths.directoryOf(process.argv[1]), "../..")));
Protocol.serve(Server.handlers(Server.create(GameFiles.quadplayRoot())));
