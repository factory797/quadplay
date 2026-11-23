/// <reference path="api_index.js" />
/// <reference path="protocol.js" />
/// <reference path="compile.js" />
/// <reference path="assist.js" />
/// <reference path="navigate.js" />

// Language server for Pyxlscript: the server state, the method table, lifecycle, document sync, and the helpers that the other
// server modules share. Defines the global `Server`. Positions are zero-based lines and UTF-16 code unit offsets. The server is
// single-threaded; `create(root)` returns the state that every function of the server modules takes first. State fields:
// - index, members, names, memberNames, objects: the manual's entries by name, by member, and by API object
// - documents: Map uri -> text of the open document, from the last didOpen or didChange
// - shutDown, initializedOk, snippetSupport, fileRenameSupport: client lifecycle and capability flags
// - published: Map game.json path -> Map file path -> URI of the files with diagnostics from its last compile
// - gameOf: Map file path -> game.json path of the last compile that was started from that file
// - identifier, scans, unlisted: the scan state of Navigate

"use strict";

const Server = (function () {
    // LSP SymbolKind of Definitions.scan kinds
    const SYMBOL_KIND = Object.freeze({mode: 2, section: 6, function: 12, variable: 13, parameter: 13, constant: 14, asset: 14});
    // LSP ErrorCodes.ServerNotInitialized
    const SERVER_NOT_INITIALIZED = -32002;

    /** @typedef {any[]} Entries */
    /**
     * @typedef {{
     *     index: Map<string, Entries>, members: Map<string, Entries>, documents: Map<string, string>, names: string[],
     *     memberNames: string[], objects: Map<string, [Map<string, Entries>, string[]]>, shutDown: boolean,
     *     initializedOk: boolean, snippetSupport: boolean, fileRenameSupport: boolean,
     *     published: Map<string, Map<string, string>>, gameOf: Map<string, string>, identifier: RegExp | null,
     *     scans: Map<string, Map<string, any[]>>, unlisted: Map<string, any[]>,
     * }} ServerState
     */

    // Return the number that `table` gives `kind`; throw for a kind that the table lacks
    /** @param {Readonly<Record<string, number>>} table @param {string} kind @return {number} */
    function kindNumber(table, kind) {
        if (!Object.hasOwn(table, kind)) {
            throw new Error(`no LSP kind number for "${kind}"`);
        }
        return table[kind];
    }

    /** @param {unknown} value @return {boolean} Whether value is a plain object, as a JSON object parses */
    function isObject(value) {
        return value !== null && typeof value === "object" && !Array.isArray(value);
    }

    // Return the value at capabilities.{keys} of the initialize params, else null
    /** @param {any} params @param {string[]} keys @return {any} */
    function clientCapability(params, ...keys) {
        return ["capabilities", ...keys].reduce((value, key) => (isObject(value) && Object.hasOwn(value, key) ? value[key] : null), params);
    }

    // Return whether the client applies a WorkspaceEdit with documentChanges that contains a RenameFile
    /** @param {any} params @return {boolean} */
    function fileRenameSupport(params) {
        const operations = clientCapability(params, "workspace", "workspaceEdit", "resourceOperations");
        return clientCapability(params, "workspace", "workspaceEdit", "documentChanges") === true && Array.isArray(operations) && operations.includes("rename");
    }

    // REQUEST CHECKS

    // Return the value at the key path in nested objects. Throws InvalidParams when a step is not an object or lacks the key.
    /** @param {any} params @param {string[]} path @return {any} */
    function dig(params, ...path) {
        let value = params;
        for (const key of path) {
            if (!isObject(value) || !Object.hasOwn(value, key)) {
                throw new Protocol.RpcError(Protocol.INVALID_PARAMS, `params lack ${path.join(".")}`);
            }
            value = value[key];
        }
        return value;
    }

    // Throw InvalidParams unless the request params are an object
    /** @param {any} params */
    function requireObject(params) {
        if (!isObject(params)) {
            throw new Protocol.RpcError(Protocol.INVALID_PARAMS, "params must be an object");
        }
    }

    /** @param {string} text */
    function log(text) {
        process.stderr.write(text + "\n");
    }

    // STATE

    // Return the state of a server for the repository at `root`
    /** @param {string} root @return {ServerState} */
    function create(root) {
        const index = ApiIndex.buildIndex(root);
        const members = ApiIndex.buildMemberIndex(index);
        // API object name -> member table of the dotted names `object.member`
        /** @type {Map<string, Map<string, Entries>>} */
        const owned = new Map();
        for (const [member, entries] of members) {
            for (const entry of entries) {
                const owner = entry.name.slice(0, entry.name.lastIndexOf("."));
                const table = owned.get(owner) || new Map();
                owned.set(owner, table.set(member, (table.get(member) || []).concat([entry])));
            }
        }
        /** @type {Map<string, [Map<string, Entries>, string[]]>} */
        const objects = new Map();
        for (const [owner, table] of owned) {
            objects.set(owner, [table, Array.from(table.keys()).sort()]);
        }
        return {
            index, members, documents: new Map(), names: Array.from(index.keys()).sort(),
            memberNames: Array.from(members.keys()).sort(), objects,
            shutDown: false, initializedOk: false, snippetSupport: false, fileRenameSupport: false,
            published: new Map(), gameOf: new Map(), identifier: null, scans: new Map(), unlisted: new Map(),
        };
    }

    // LIFECYCLE

    /** @param {ServerState} state */
    function rejectAfterShutdown(state) {
        if (state.shutDown) {
            throw new Protocol.RpcError(Protocol.INVALID_REQUEST, "the server has received shutdown");
        }
    }

    /** @param {ServerState} state */
    function requireInitialized(state) {
        rejectAfterShutdown(state);
        if (!state.initializedOk) {
            throw new Protocol.RpcError(SERVER_NOT_INITIALIZED, "the server has not received initialize");
        }
    }

    /** @param {ServerState} state @param {any} params @return {object} */
    function initialize(state, params) {
        rejectAfterShutdown(state);
        requireObject(params);
        state.initializedOk = true;
        state.snippetSupport = clientCapability(params, "textDocument", "completion", "completionItem", "snippetSupport") === true;
        state.fileRenameSupport = fileRenameSupport(params);
        return {
            capabilities: {
                textDocumentSync: {openClose: true, change: 1, save: true},
                completionProvider: {},
                hoverProvider: true,
                definitionProvider: true,
                documentSymbolProvider: true,
                signatureHelpProvider: {triggerCharacters: ["(", ","]},
                referencesProvider: true,
                renameProvider: true,
            },
            serverInfo: {name: "quadplay-lsp"},
        };
    }

    // DOCUMENT SYNC

    /** @param {ServerState} state @param {any} params */
    function didOpen(state, params) {
        const uri = dig(params, "textDocument", "uri");
        state.documents.set(uri, dig(params, "textDocument", "text"));
        Compile.requestCompile(state, uri);
        Navigate.rescan(state, uri);
    }

    // Throws a plain Error for a change that full text sync cannot apply, which is any change that is not an object with a string
    // text and no range; the connection ends with it
    /** @param {ServerState} state @param {any} params */
    function didChange(state, params) {
        const uri = params.textDocument.uri;
        if (!state.documents.has(uri)) {
            throw new Error(`didChange for a document that is not open: ${uri}`);
        }
        const changes = params.contentChanges;
        if (!Array.isArray(changes) || changes.length === 0
            || changes.some((/** @type {any} */ change) => !isObject(change) || Object.hasOwn(change, "range") || typeof change.text !== "string")) {
            throw new Error("full text sync needs content changes without a range");
        }
        state.documents.set(uri, changes[changes.length - 1].text);
        Navigate.rescan(state, uri);
    }

    // Throws a plain Error for a document that is not open; the connection ends with it
    /** @param {ServerState} state @param {any} params */
    function didClose(state, params) {
        if (!state.documents.delete(params.textDocument.uri)) {
            throw new Error(`didClose for a document that is not open: ${params.textDocument.uri}`);
        }
    }

    /** @param {ServerState} state @param {any} params */
    function didSave(state, params) {
        Compile.requestCompile(state, dig(params, "textDocument", "uri"));
    }

    // METHOD TABLE

    // Return the handler table for Protocol.serve: an object from method name to a function of the params. `exit` ends the process
    // with status 0 after shutdown, else 1; every compile has published by then, because compiles run inside the handler that
    // triggers them.
    /** @param {ServerState} state @return {Record<string, (params: any) => any>} */
    function handlers(state) {
        return {
            "initialize": (params) => initialize(state, params),
            "initialized": () => null,
            "shutdown": () => {
                requireInitialized(state);
                state.shutDown = true;
            },
            "exit": () => process.exit(state.shutDown ? 0 : 1),
            "textDocument/didOpen": (params) => didOpen(state, params),
            "textDocument/didChange": (params) => didChange(state, params),
            "textDocument/didClose": (params) => didClose(state, params),
            "textDocument/didSave": (params) => didSave(state, params),
            "textDocument/completion": (params) => Assist.completion(state, params),
            "textDocument/hover": (params) => Assist.hover(state, params),
            "textDocument/definition": (params) => Navigate.definition(state, params),
            "textDocument/documentSymbol": (params) => Navigate.documentSymbol(state, params),
            "textDocument/signatureHelp": (params) => Assist.signatureHelp(state, params),
            "textDocument/references": (params) => Navigate.references(state, params),
            "textDocument/rename": (params) => Navigate.rename(state, params),
        };
    }

    return {SYMBOL_KIND, kindNumber, fileRenameSupport, dig, requireObject, requireInitialized, log, create, handlers};
})();
