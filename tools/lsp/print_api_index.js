/// <reference path="node_api.js" />
/// <reference path="paths.js" />
/// <reference path="game_files.js" />
/// <reference path="api_index.js" />
// Print the manual's API index as JSON: one key per documented name, each the list of its entries with a kind. This is the one
// parse of the manual; `_dev/update_ide_plugins.py` reads it for the editor plugins and the server reads it for completion.
// Run it on the vendored centroid with the closure of this file's reference lines, from any directory.

"use strict";

(function () {
    GameFiles.setQuadplayRoot(Paths.normalizePath(Paths.joinPath(Paths.directoryOf(process.argv[1]), "../..")));
    process.stdout.write(JSON.stringify(Object.fromEntries(ApiIndex.buildIndex(GameFiles.quadplayRoot()))));
})();
