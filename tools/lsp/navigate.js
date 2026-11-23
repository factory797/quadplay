/// <reference path="assist.js" />
/// <reference path="definitions.js" />
/// <reference path="game_files.js" />
/// <reference path="paths.js" />
/// <reference path="protocol.js" />
/// <reference path="../../console/WorkJSON.js" />
// Definition, references, rename and documentSymbol over the scan records of a game's files. State fields: documents, scans (game.json
// path to a Map of file path to records, in game.json order), unlisted (path of a file that no game.json lists to its records),
// identifier, index, fileRenameSupport.

"use strict";

const Navigate = (function () {
    const isMode = (/** @type {any} */ item) => item.kind === "mode" && !item.file.endsWith(".game.json");
    const key = (/** @type {any} */ item) => `${item.file}\0${item.line}\0${item.character}`;
    const span = (/** @type {any} */ line, /** @type {any} */ character, /** @type {any} */ name) => ({start: {line, character}, end: {line, character: character + name.length}});
    const byStart = (/** @type {any} */ a, /** @type {any} */ b) => a.line - b.line || a.character - b.character;
    const fileOf = (/** @type {any} */ uri) => Paths.normalizePath(Paths.pathOf(uri));
    const identifier = (/** @type {any} */ state) => (state.identifier ??= Definitions.identifierRegex());
    const scanFile = (/** @type {any} */ state, /** @type {any} */ path) => Definitions.scan(path, Compile.openText(state, path), identifier(state));

    // Scan the game.json, scripts and modes of a game
    /** @param {any} state @param {any} gamePath */
    function scanGame(state, gamePath) {
        let json = {};
        try {
            json = WorkJSON.parse(Compile.openText(state, gamePath));
        } catch (error) {
            Server.log(`${gamePath} does not parse: ${error}`);
        }
        const gameUrl = makeGameURLAbsolute(gamePath);
        const listed = (/** @type {any} */ names, /** @type {string} */ suffix) => (Array.isArray(names) ? names : []).filter((name) => typeof name === "string")
            .map((name) => Paths.normalizePath(GameFiles.pathOfFileUrl(makeURLAbsolute(gameUrl, name + suffix))));
        const paths = [Paths.normalizePath(gamePath), ...listed(Object(json).scripts, ""), ...listed(Object(json).modes, ".pyxl")];
        state.scans.set(gamePath, new Map(paths.map((path) => [path, scanFile(state, path)])));
    }

    // Return [file path, game.json path or null], scanning the game on first use
    /** @param {any} state @param {any} uri @return {[string, string | null]} */
    function indexOf(state, uri) {
        if (!uri.startsWith("file:")) {
            return [uri, null];
        }
        const gamePath = Compile.findGameJson(Paths.directoryOf(fileOf(uri)))[0];
        if (gamePath !== null && !state.scans.has(gamePath)) {
            scanGame(state, gamePath);
        }
        return [fileOf(uri), gamePath];
    }

    /** @param {any} state @param {any} uri */
    function rescan(state, uri) {
        const [path, gamePath] = indexOf(state, uri);
        if (gamePath !== null && state.scans.get(gamePath).has(path)) {
            state.scans.get(gamePath).set(path, scanFile(state, path));
        } else {
            state.unlisted.delete(path);
        }
    }

    // Return [records of the document, records of the other files of its game]
    /** @param {any} state @param {any} uri @return {[any[], any[][]]} */
    function definitionsOf(state, uri) {
        const [path, gamePath] = indexOf(state, uri);
        const scans = gamePath === null ? new Map() : state.scans.get(gamePath);
        if (scans.has(path)) {
            return [scans.get(path), [...scans].filter(([other]) => other !== path).map(([, items]) => items)];
        }
        if (!state.unlisted.has(path)) {
            state.unlisted.set(path, scanFile(state, path));
        }
        return [state.unlisted.get(path), []];
    }

    // Return the records visible at `row`, one list per scope, innermost first: functions around the row, the mode section, the
    // mode, the globals
    /** @param {any} state @param {any} uri @param {number} row @return {any[][]} */
    function visible(state, uri, row) {
        const [here, others] = definitionsOf(state, uri);
        const around = (/** @type {any} */ item) => item.line <= row && row <= item.end_line;
        const scopes = here.filter((item) => item.kind === "function" && around(item)).sort((a, b) => b.line - a.line).map((item) => item.name);
        const sections = here.filter((item) => item.kind === "section" && item.line <= row);
        const section = sections.reduce((best, item) => (item.line > best.line ? item : best), sections[0]);
        for (const mode of here.filter(isMode)) {
            if (section !== undefined && section.name !== "init") {
                scopes.push(`${mode.name}.${section.name}`);
            }
            scopes.push(mode.name);
        }
        scopes.push("global");
        const tiers = scopes.map((scope) => here.filter((item) => item.scope === scope &&
            (["function", "section", "mode"].includes(item.kind) || item.end_line === undefined || around(item))));
        tiers[tiers.length - 1].push(...others.flat().filter((item) => item.scope === "global"));
        return tiers;
    }

    // Return the last record at or above `row`, else the first
    /** @param {any[]} items @param {number} row */
    function nearest(items, row) {
        const above = items.filter((item) => item.line <= row);
        return above.length > 0 ? above[above.length - 1] : items[0];
    }

    // Return the declarations that `name` at `row` refers to: the nearest one in the innermost scope that has it, or every global
    /** @param {any} state @param {any} uri @param {number} row @param {string} name @return {any[]} */
    function declarations(state, uri, row, name) {
        const tiers = visible(state, uri, row);
        const position = tiers.findIndex((tier) => tier.some((item) => item.name === name));
        const matches = position < 0 ? [] : tiers[position].filter((item) => item.name === name);
        return position < 0 || position === tiers.length - 1 ? matches : [nearest(matches, row)];
    }

    // Return [name, line, character] of every name in a file that can refer to a declaration
    /** @param {any} state @param {string} path @param {any} uri @return {[string, number, number][]} */
    function sites(state, path, uri) {
        const text = Compile.openText(state, path);
        if (!path.endsWith(".game.json")) {
            return Definitions.uses(text, identifier(state));
        }
        /** @type {[string, number, number][]} */
        const declared = definitionsOf(state, uri)[0].map((item) => [item.name, item.line, item.character]);
        return declared.concat(Definitions.startModeSites(text));
    }

    // Return [uri, name, row] of the name at the request position, else null
    /** @param {any} state @param {any} params @return {[string, string, number] | null} */
    function siteAt(state, params) {
        const row = Assist.locate(state, params)[2];
        const uri = Server.dig(params, "textDocument", "uri");
        const character = Server.dig(params, "position", "character");
        const site = sites(state, fileOf(uri), uri).find(([name, line, column]) => line === row && column <= character && character <= column + name.length);
        return site === undefined ? null : [uri, site[0], row];
    }

    // Return [declarations, [path, uri, line, character] of every name in the game's files that refers to them]
    /** @param {any} state @param {any} uri @param {string} name @param {number} row @return {[any[], any[]]} */
    function referringSites(state, uri, name, row) {
        const declared = declarations(state, uri, row, name);
        const targets = new Set(declared.map(key));
        const [path, gamePath] = indexOf(state, uri);
        const paths = gamePath !== null && state.scans.get(gamePath).has(path) ? [...state.scans.get(gamePath).keys()] : [path];
        const found = [];
        for (const other of paths) {
            const otherUri = other === path ? uri : Paths.fileUri(other);
            for (const [siteName, line, character] of sites(state, other, otherUri)) {
                if (siteName === name && declarations(state, otherUri, line, name).some((item) => targets.has(key(item)))) {
                    found.push([other, otherUri, line, character]);
                }
            }
        }
        return [declared, found];
    }

    // Return the Location of the innermost definition at the position, or a list for several globals in game.json order
    /** @param {any} state @param {any} params */
    function definition(state, params) {
        const site = siteAt(state, params);
        if (site === null) {
            return null;
        }
        const [uri, name, row] = site;
        const gamePath = indexOf(state, uri)[1];
        const order = gamePath === null ? [] : [...state.scans.get(gamePath).keys()];
        const found = declarations(state, uri, row, name);
        // An unlisted file gets the largest rank
        const rank = (/** @type {any} */ item) => order.indexOf(item.file) >>> 0;
        const locations = found.filter((item) => item.kind !== "mode" || isMode(item) || !found.some(isMode)).sort((a, b) => rank(a) - rank(b) || byStart(a, b))
            .map((item) => ({uri: item.file === fileOf(uri) ? uri : Paths.fileUri(item.file), range: span(item.line, item.character, item.name)}));
        return locations.length > 1 ? locations : (locations[0] || null);
    }

    // Return the Locations of every name that refers to the declarations at the position
    /** @param {any} state @param {any} params */
    function references(state, params) {
        const site = siteAt(state, params);
        if (site === null) {
            return null;
        }
        const [declared, found] = referringSites(state, site[0], site[1], site[2]);
        const declaredKeys = new Set(declared.map(key));
        const include = Server.dig(params, "context", "includeDeclaration") === true;
        return declared.length === 0 ? null : found.filter(([path, , line, character]) => include || !declaredKeys.has(key({file: path, line, character})))
            .map(([, uri, line, character]) => ({uri, range: span(line, character, site[1])}));
    }

    // Return the WorkspaceEdit that renames the declarations at the position and every name that refers to them. A mode's rename
    // also renames its file. A rename that cannot apply throws REQUEST_FAILED.
    /** @param {any} state @param {any} params */
    function rename(state, params) {
        const site = siteAt(state, params);
        const fail = (/** @type {string} */ message) => new Protocol.RpcError(Protocol.REQUEST_FAILED, message);
        if (site === null) {
            throw fail("there is no name to rename at this position");
        }
        const [uri, name, row] = site;
        const newName = Server.dig(params, "newName");
        const [declared, found] = referringSites(state, uri, name, row);
        if (declared.length > 0 && newName === name) {
            return null;
        }
        const mode = declared.some((item) => item.kind === "mode");
        const whole = new RegExp(`^(?:${identifier(state).source})$`, identifier(state).flags.replace(/[gy]/g, ""));
        /** @type {[boolean, string][]} */
        const refusals = [
            [declared.length === 0, `"${name}" has no declaration in the game`],
            [typeof newName !== "string" || !whole.test(newName), `"${newName}" is not a legal identifier`],
            [state.index.has(newName), `"${newName}" is built in; choose another name`],
            [mode && String(newName)[0] === String(newName)[0].toLowerCase(), `"${newName}" is not a legal mode name: mode names start with a capital letter`],
            [found.some(([, siteUri, line]) => declarations(state, siteUri, line, newName).length > 0), `"${newName}" is already declared where "${name}" is used`],
            [mode && !state.fileRenameSupport, "renaming a mode renames its file, and this client does not support file renames"],
        ];
        const refusal = refusals.find(([refused]) => refused);
        if (refusal !== undefined) {
            throw fail(refusal[1]);
        }
        /** @type {Map<string, any[]>} */
        const edits = new Map();
        for (const [, siteUri, line, character] of found) {
            edits.set(siteUri, (edits.get(siteUri) || []).concat([{range: span(line, character, name), newText: newName}]));
        }
        if (!mode) {
            return {changes: Object.fromEntries(edits)};
        }
        /** @type {any[]} */
        const documentChanges = [...edits].map(([siteUri, fileEdits]) => ({textDocument: {uri: siteUri, version: null}, edits: fileEdits}));
        for (const item of declared.filter(isMode)) {
            documentChanges.push({kind: "rename", oldUri: Paths.fileUri(item.file), newUri: Paths.fileUri(Paths.joinPath(Paths.directoryOf(item.file), newName + ".pyxl"))});
        }
        return {documentChanges};
    }

    // Return the DocumentSymbols of a file: each mode with its sections and their definitions, then the global definitions
    /** @param {any} state @param {any} params */
    function documentSymbol(state, params) {
        Server.requireInitialized(state);
        Server.requireObject(params);
        const uri = Server.dig(params, "textDocument", "uri");
        if (!state.documents.has(uri)) {
            throw new Protocol.RpcError(Protocol.INVALID_PARAMS, `document is not open: ${uri}`);
        }
        const lines = state.documents.get(uri).split(Definitions.LINE_BREAK);
        const items = [...definitionsOf(state, uri)[0]].sort(byStart);
        const symbol = (/** @type {any} */ item, /** @type {any[]} */ children, /** @type {number} */ end) => ({
            name: item.name,
            kind: Server.kindNumber(Server.SYMBOL_KIND, item.kind),
            children,
            range: {start: {line: item.line, character: 0}, end: {line: end, character: lines[end].length}},
            selectionRange: span(item.line, item.character, item.name),
        });
        const definitionSymbol = (/** @type {any} */ item) => symbol(item, item.kind !== "function" ? [] : items.filter((parameter) =>
            parameter.kind === "parameter" && parameter.scope === item.name && item.line <= parameter.line && parameter.line <= item.end_line)
            .map((parameter) => symbol(parameter, [], parameter.line)), item.kind === "function" ? item.end_line : item.line);
        const declared = (/** @type {string} */ scope) => items.filter((item) => item.scope === scope && item.kind !== "section").map(definitionSymbol);
        const modes = items.filter(isMode);
        const symbols = modes.map((mode) => {
            const children = declared(mode.name);
            for (const section of items.filter((item) => item.kind === "section" && item.scope === mode.name)) {
                children.push(symbol(section, declared(`${mode.name}.${section.name}`), section.end_line));
            }
            return symbol(mode, children.sort((a, b) => byStart(a.selectionRange.start, b.selectionRange.start)), mode.end_line);
        });
        return symbols.concat(items.filter((item) => item.scope === "global" && !modes.includes(item)).map(definitionSymbol));
    }

    return {identifier, rescan, definitionsOf, visible, nearest, definition, references, rename, documentSymbol};
})();
