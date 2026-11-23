/// <reference path="node_api.js" />
/// <reference path="protocol.js" />
/// <reference path="definitions.js" />
/// <reference path="game_files.js" />
/// <reference path="paths.js" />
/// <reference path="lsp_server.js" />
/// <reference path="../../console/WorkJSON.js" />
// Diagnostics of the language server: the compiles of the games of the open files, and the published results. Defines the
// global `Compile`. Every function takes the server state first. The state has these fields for this module:
// - documents: Map of URI to the text of an open document
// - gameOf: Map of file path to the game.json path of the last compile started from that file
// - published: Map of game.json path to a Map of file path to URI, for the files with diagnostics from its last compile
//
// A trigger loads its game with GameFiles.loadGame, compiles it with `compileErrors` on the main thread, and publishes the result
// before the server handles the next message. A game that fails to load publishes its error and is not compiled.
//
// `compileErrors(gamePath, gameSource, fileContents)` takes the result of GameFiles.loadGame and returns an array of
// {url, lineNumber, message}, empty when the game compiles. `lineNumber` is a 1-based number or null. compile() stops at the first
// file that fails, so the array has that error, then the first error of each later script and mode, found by compiling the file
// alone. A compile that throws a value without a url gives one error with a null lineNumber at the game.json URL.

"use strict";

const Compile = (function () {
    // GAME SEARCH
    // Return the names in `directory`, none for a directory that does not exist
    /** @param {string} directory @return {string[]} */
    function listNames(directory) {
        if (directory === "") {
            return [];
        }
        try {
            return NodeApi.fs.readdirSync(directory);
        } catch (/** @type {any} */ thrown) {
            if (thrown.code === "ENOENT") {
                return [];
            }
            throw thrown;
        }
    }
    // Return [path, null] of the *.game.json in the nearest directory from `directory` upward that contains exactly one.
    // A directory that does not exist counts as empty. Return [null, reason] when a directory has more than one *.game.json,
    // with the reason naming them, or when the search reaches the filesystem root without finding one.
    /** @param {string} directory @return {[string | null, string | null]} */
    function findGameJson(directory) {
        let current = directory;
        for (;;) {
            const names = listNames(current).filter((name) => name.endsWith(".game.json")).sort();
            if (names.length > 1) {
                return [null, `more than one *.game.json in ${current}: ${names.join(", ")}`];
            }
            if (names.length === 1) {
                return [Paths.joinPath(current, names[0]), null];
            }
            const parent = Paths.directoryOf(current);
            if (parent === current) {
                return [null, `no *.game.json found in ${directory} or any parent directory`];
            }
            current = parent;
        }
    }

    // DOCUMENTS

    // Return the text of the open document at `path`, else the text of the file, else the empty string
    /** @param {any} state @param {string} path @return {string} */
    function openText(state, path) {
        for (const [uri, text] of state.documents) {
            if (Paths.pathOf(uri) === path) {
                return text;
            }
        }
        try {
            return NodeApi.fs.readFileSync(path, "utf8");
        } catch (/** @type {any} */ thrown) {
            if (thrown.code === "ENOENT") {
                return "";
            }
            throw thrown;
        }
    }

    // Return the LSP Diagnostic for a compiler error. Compiler lines start at 1 and LSP lines at 0.
    /** @param {any} state @param {{url: string, lineNumber: number | null, message: string}} error @return {any} */
    function diagnostic(state, error) {
        let line = 0;
        if (Number.isInteger(error.lineNumber) && /** @type {number} */ (error.lineNumber) >= 1) {
            line = /** @type {number} */ (error.lineNumber) - 1;
        } else {
            Server.log(`error without a line number in ${error.url}: ${error.message}`);
        }
        const lines = openText(state, Paths.pathOf(error.url)).split(Definitions.LINE_BREAK);
        const width = line < lines.length ? lines[line].length : 0;
        return {range: {start: {line, character: 0}, end: {line, character: width}}, severity: 1, source: "quadplay", message: error.message};
    }

    // PUBLISHING

    // Publish empty lists for the files marked by the game that `path` was last compiled with, unless that game is `gamePath`
    /** @param {any} state @param {string} path @param {string | null} gamePath */
    function clearEarlierGame(state, path, gamePath) {
        if (!state.gameOf.has(path) || state.gameOf.get(path) === gamePath) {
            return;
        }
        const earlier = state.gameOf.get(path);
        state.gameOf.delete(path);
        const marked = state.published.has(earlier) ? state.published.get(earlier) : new Map();
        state.published.delete(earlier);
        for (const [markedPath, markedUri] of marked) {
            if (markedPath !== path) {
                Protocol.notify("textDocument/publishDiagnostics", {uri: markedUri, diagnostics: []});
            }
        }
    }

    // Publish one Warning on line 0 of the file, and write the same text to the log
    /** @param {any} state @param {string} path @param {string} uri @param {string | null} problem */
    function publishWarning(state, path, uri, problem) {
        if (problem === null) {
            throw new Error("publishWarning needs a problem");
        }
        Server.log(problem);
        const width = openText(state, path).split(Definitions.LINE_BREAK)[0].length;
        const warning = {range: {start: {line: 0, character: 0}, end: {line: 0, character: width}}, severity: 2, source: "quadplay", message: problem};
        Protocol.notify("textDocument/publishDiagnostics", {uri, diagnostics: [warning]});
    }

    // Publish the result of a compile of `gamePath`
    /** @param {any} state @param {string} gamePath @param {string[]} uris @param {any[]} errors */
    function finishCompile(state, gamePath, uris, errors) {
        /** @type {Map<string, string>} */
        const targets = new Map(state.published.has(gamePath) ? state.published.get(gamePath) : []);
        for (const uri of uris) {
            targets.set(Paths.pathOf(uri), uri);
        }
        /** @type {Map<string, any[]>} */
        const diagnostics = new Map();
        for (const error of errors) {
            const errorPath = Paths.pathOf(error.url);
            if (!diagnostics.has(errorPath)) {
                diagnostics.set(errorPath, []);
            }
            /** @type {any[]} */ (diagnostics.get(errorPath)).push(diagnostic(state, error));
            if (!targets.has(errorPath)) {
                targets.set(errorPath, error.url);
            }
        }
        for (const [targetPath, targetUri] of targets) {
            Protocol.notify("textDocument/publishDiagnostics", {uri: targetUri, diagnostics: diagnostics.has(targetPath) ? diagnostics.get(targetPath) : []});
        }
        state.published.set(gamePath, new Map(Array.from(diagnostics.keys(), (targetPath) => [targetPath, targets.get(targetPath)])));
    }

    // COMPILE

    // A mode file that compiles and has no code; its title is not compared with the mode name
    const EMPTY_MODE = "Empty\n=====\n";

    // A thrown value of compile() that has no url
    class EngineFault extends Error {
        /** @param {string} message */
        constructor(message) {
            super(message);
            this.name = "EngineFault";
        }
    }

    // Copy plain data, so that compile() cannot change what a later call receives
    /** @param {any} value @return {any} */
    function copy(value) {
        return JSON.parse(JSON.stringify(value));
    }

    // Run compile() of the compiler on the loaded game. Return the {url, lineNumber, message} error, or null when it compiles.
    // Throw EngineFault for a thrown value without a url.
    /** @param {any} gameSource @param {Record<string, string>} fileContents @return {{url: string, lineNumber: number | null, message: string | null} | null} */
    function compileOnce(gameSource, fileContents) {
        try {
            compile(copy(gameSource), copy(fileContents), false);
        } catch (/** @type {any} */ thrown) {
            if (thrown !== null && typeof thrown === "object" && !(thrown instanceof Error) && "url" in thrown) {
                return {
                    url: thrown.url,
                    lineNumber: thrown.lineNumber === undefined ? null : thrown.lineNumber,
                    message: thrown.message === undefined ? null : thrown.message,
                };
            }
            throw new EngineFault(String(thrown));
        }
        return null;
    }

    // Return the first error of the file at url, or null when it compiles. Every other script and mode is empty.
    /** @param {any} gameSource @param {Record<string, string>} fileContents @param {string} url */
    function compileAlone(gameSource, fileContents, url) {
        const modeUrls = new Set(gameSource.modes.map((/** @type {{url: string}} */ mode) => mode.url));
        /** @type {Record<string, string>} */
        const contents = {};
        for (const [key, text] of Object.entries(fileContents)) {
            if (key === url || key === gameSource.jsonURL) {
                contents[key] = text;
            } else {
                contents[key] = modeUrls.has(key) ? EMPTY_MODE : "\n";
            }
        }
        return compileOnce(gameSource, contents);
    }

    // Compile the loaded game and return its errors, empty when it is clean
    /** @param {any} gameSource @param {Record<string, string>} fileContents @return {any[]} */
    function compileGame(gameSource, fileContents) {
        const error = compileOnce(gameSource, fileContents);
        if (error === null) {
            return [];
        }
        const errors = [error];
        const urls = gameSource.scripts.concat(gameSource.modes.map((/** @type {{url: string}} */ mode) => mode.url));
        if (!urls.includes(error.url)) {
            return errors;
        }
        for (const url of urls.slice(urls.indexOf(error.url) + 1)) {
            const later = compileAlone(gameSource, fileContents, url);
            if (later !== null) {
                errors.push(later);
            }
        }
        return errors;
    }

    // Return the compiler errors of the game. A thrown value without a url becomes one error without a line in the game.json.
    /** @param {string} gamePath @param {any} gameSource @param {Record<string, string>} fileContents @return {any[]} */
    function compileErrors(gamePath, gameSource, fileContents) {
        try {
            return compileGame(gameSource, fileContents);
        } catch (error) {
            if (error instanceof EngineFault) {
                return [{url: Paths.fileUri(gamePath), lineNumber: null, message: error.message}];
            }
            throw error;
        }
    }

    // Parse game.json text as the compiler scripts do: WorkJSON, then the data that JSON.stringify keeps.
    // Throw GameLoadError for text that WorkJSON rejects.
    /** @param {string} text @return {any} */
    function parseJson(text) {
        try {
            return JSON.parse(JSON.stringify(WorkJSON.parse(text)));
        } catch (/** @type {any} */ thrown) {
            throw new GameFiles.GameLoadError(String(thrown));
        }
    }

    // Load the game of `gamePath`, compile it, and publish the result. A game that fails to load gets its error published and
    // is not compiled.
    /** @param {any} state @param {string} gamePath @param {string[]} uris */
    function compileGameOf(state, gamePath, uris) {
        /** @type {{gameSource: any, fileContents: Record<string, string>}} */
        let loaded;
        try {
            loaded = GameFiles.loadGame(gamePath, parseJson, false);
        } catch (/** @type {any} */ thrown) {
            if (!(thrown instanceof GameFiles.GameLoadError)) {
                throw thrown;
            }
            finishCompile(state, gamePath, uris, [{url: Paths.fileUri(gamePath), lineNumber: null, message: thrown.message}]);
            return;
        }
        finishCompile(state, gamePath, uris, compileErrors(gamePath, loaded.gameSource, loaded.fileContents));
    }

    // Compile the game of the file at `uri` and publish the diagnostics of each file of the game. A file with diagnostics from
    // the previous compile of this game gets an empty list when it is clean now. A file gets one Warning when the search ends at
    // a directory with more than one game.json file or at the filesystem root. A file whose search ends at a different game than
    // its last compile first clears the diagnostics of the earlier game.
    /** @param {any} state @param {string} uri */
    function requestCompile(state, uri) {
        if (!uri.startsWith("file:")) {
            return;
        }
        const path = Paths.pathOf(uri);
        const [gamePath, problem] = findGameJson(Paths.directoryOf(path));
        clearEarlierGame(state, path, gamePath);
        if (gamePath === null) {
            publishWarning(state, path, uri, problem);
            return;
        }
        state.gameOf.set(path, gamePath);
        compileGameOf(state, gamePath, [uri]);
    }

    return {findGameJson, requestCompile, openText};
})();
