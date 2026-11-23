// Defines the global `NodeApi` with the module `fs` for the language server scripts.
//
// The scripts are global scripts, and a `require` call in one makes the type checker read the file as a module, so they take
// their modules from `NodeApi`. The global `require` is the one that centroid defines.

"use strict";

const NodeApi = (function () {
    const load = /** @type {(name: string) => any} */ (/** @type {any} */ (globalThis)["require"]);
    return {
        fs: /** @type {typeof import("node:fs")} */ (load("fs")),
    };
})();
