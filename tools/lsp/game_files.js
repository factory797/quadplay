/// <reference path="node_api.js" />
/// <reference path="browser_globals.js" />
/// <reference path="../../console/WorkJSON.js" />
/// <reference path="../../console/vendor/vectorify.js" />
/// <reference path="../../console/quadplay-load.js" />
/// <reference path="../../console/pyxlscript-compiler.js" />
/// <reference path="../../console/game-json-checks.js" />
// Load the files of a quadplay game that the Pyxlscript compiler reads. Defines the global `GameFiles`.
// `loadGame(gamePath, parseJson, includeOs)` returns {gameSource, fileContents} as compile() in console/pyxlscript-compiler.js
// reads them. `gamePath` is the absolute path of a .game.json file or of a game directory, with "/" or "\" separators and an
// optional drive letter. `includeOs` false leaves out the OS script and modes that processGameJSON in console/quadplay-load.js
// adds to every game. `setQuadplayRoot` sets the directory of console/, the target of quad:// URLs.

"use strict";

const GameFiles = (function () {
    const OS_SCRIPTS = ["quad://console/os/_ui.pyxl"];
    const OS_MODES = ["SystemMenu", "ConfirmDialog", "GameCredits", "SetControls", "ControlsMenu", "ControllerOrder", "NewHost", "OnlineMenu"]
        .map((name) => "quad://console/os/_" + name);
    let rootDirectory = "";

    // Set the quadplay root. quadplay-load.js resolves a quad:// URL against location.href, the URL of console/quadplay.html.
    /** @param {string} directory */
    function setQuadplayRoot(directory) {
        rootDirectory = directory;
        location.href = "file://" + (directory.startsWith("/") ? "" : "/") + directory + "/console/quadplay.html";
    }

    // Raised for a wrong game.json and for a file that fails to read
    class GameLoadError extends Error {}
    GameLoadError.prototype.name = "GameLoadError";

    /** @param {string} message @return {never} */
    function fail(message) {
        throw new GameLoadError(message);
    }

    // Return the path of a file URL; a drive letter loses the slash before it
    /** @param {string} url */
    const pathOfFileUrl = (url) => url.slice("file://".length).replace(/^\/(?=[A-Za-z]:)/, "");

    /** @param {string} url */
    function readUrl(url) {
        try {
            return NodeApi.fs.readFileSync(pathOfFileUrl(url), "utf8");
        } catch (/** @type {any} */ error) {
            return fail(`Failed to load "${url}". Missing or unreadable file (${error.code})`);
        }
    }

    // Return the {name, url} of each mode
    /** @param {string} gameUrl @param {any} json @param {string} text */
    function modeList(gameUrl, json, text) {
        /** @param {string} key */
        const lineOf = (key) => text.slice(0, Math.max(text.indexOf(key), 0)).split("\n").length;
        const names = GameJSONChecks.modeList(gameUrl, json.modes, json.start_mode, lineOf, fail);
        return json.modes.map((/** @type {string} */ path, /** @type {number} */ index) =>
            ({name: names[index], url: makeURLAbsolute(gameUrl, path + ".pyxl")}));
    }

    /** @param {string} gameUrl @param {string} text @param {any} json @param {boolean} includeOs */
    function loadParsedGame(gameUrl, text, json, includeOs) {
        GameJSONChecks.gameShape(gameUrl, json, fail);
        // The compiler gets its own copy, with the OS entries added
        const extended = JSON.parse(JSON.stringify(json));
        if (includeOs) {
            extended.scripts.push(...OS_SCRIPTS);
            extended.modes.push(...OS_MODES);
        }
        if (extended.modes.length === 0) {
            fail("The modes parameter is empty in " + gameUrl);
        }
        const gameSource = {
            debug: {constants: {}},
            urlBase: urlDir(gameUrl),
            json,
            extendedJSON: extended,
            jsonURL: gameUrl,
            scripts: extended.scripts.map((/** @type {unknown} */ script, /** @type {number} */ index) =>
                typeof script === "string" ? makeURLAbsolute(gameUrl, script) : fail(`Script ${index} is not a url.`)),
            modes: modeList(gameUrl, extended, text),
        };
        /** @type {Record<string, string>} */
        const fileContents = {[gameUrl]: text};
        // All validation precedes the reads
        for (const url of gameSource.scripts.concat(gameSource.modes.map((/** @type {{url: string}} */ mode) => mode.url))) {
            fileContents[url] = readUrl(url).replace(/\r/g, "");
        }
        return {gameSource, fileContents};
    }

    // An error of reading or parsing the game.json keeps its own message; any other error becomes a GameLoadError
    /** @param {string} gamePath @param {(text: string) => any} parseJson @param {boolean} includeOs */
    function loadGame(gamePath, parseJson, includeOs) {
        if (!/^(?:[\\/]|[A-Za-z]:[\\/])/.test(gamePath)) {
            fail("The game path is not absolute: " + gamePath);
        }
        const gameUrl = makeGameURLAbsolute(gamePath.replace(/\\/g, "/"));
        const text = readUrl(gameUrl);
        const json = parseJson(text);
        try {
            return loadParsedGame(gameUrl, text, json, includeOs);
        } catch (thrown) {
            throw thrown instanceof GameLoadError ? thrown : new GameLoadError(`${gamePath}: ${/** @type {Error} */ (thrown).message}`);
        }
    }

    return {GameLoadError, setQuadplayRoot, quadplayRoot: () => rootDirectory, pathOfFileUrl, loadGame};
})();
