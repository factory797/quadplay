// Language client of the Pyxlscript VS Code extension. It starts tools/lsp/lsp_server of the quadplay folder, speaks LSP over the
// pipes of that process, and registers the VS Code providers that forward each request to it. It has no npm dependency.

"use strict";

const childProcess = require("child_process");
const fs = require("fs");
const path = require("path");
// The vscode module exists only inside the extension host and has no type declarations here
const vscode = /** @type {any} */ (require("vscode"));

const LANGUAGE = "pyxlscript";
const SNIPPET_FORMAT = 2;
const METHOD_NOT_FOUND = -32601;
const SHUTDOWN_GRACE_MS = 1000;

const INITIALIZE_PARAMS = {
    processId: process.pid,
    rootUri: null,
    capabilities: {
        textDocument: {completion: {completionItem: {snippetSupport: true}}},
        workspace: {workspaceEdit: {documentChanges: true, resourceOperations: ["rename"]}},
    },
};

// CONNECTION

// JSON-RPC 2.0 with LSP framing over the pipes of a child process
class Connection {
    /** @param {childProcess.ChildProcessWithoutNullStreams} child @param {(method: string, params: any) => void} onNotification */
    constructor(child, onNotification) {
        this.child = child;
        this.onNotification = onNotification;
        this.nextId = 1;
        /** @type {Map<number, {resolve: (value: any) => void, reject: (error: Error) => void}>} */
        this.pending = new Map();
        this.buffer = Buffer.alloc(0);
        child.stdout.on("data", (chunk) => this.receive(chunk));
        child.on("exit", () => this.rejectAll("the Pyxlscript language server exited"));
        child.on("error", (error) => this.rejectAll("the Pyxlscript language server did not start: " + error.message));
    }

    /** @param {string} message */
    rejectAll(message) {
        this.pending.forEach(({reject}) => reject(new Error(message)));
        this.pending.clear();
    }

    // Parse every complete message in the buffered input; a malformed header ends the server
    /** @param {Buffer} chunk */
    receive(chunk) {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        for (;;) {
            const headerEnd = this.buffer.indexOf("\r\n\r\n");
            if (headerEnd < 0) {
                return;
            }
            const match = /^Content-Length: *(\d+)/im.exec(this.buffer.toString("ascii", 0, headerEnd));
            if (match === null) {
                this.child.kill();
                this.rejectAll("the Pyxlscript language server sent a message without Content-Length");
                return;
            }
            const start = headerEnd + 4;
            const end = start + Number(match[1]);
            if (this.buffer.length < end) {
                return;
            }
            const message = JSON.parse(this.buffer.toString("utf8", start, end));
            this.buffer = this.buffer.subarray(end);
            this.dispatch(message);
        }
    }

    // Route a notification to the handler, answer a request from the server with a method-not-found error, and settle the request that a response answers
    /** @param {any} message */
    dispatch(message) {
        if (message.method !== undefined) {
            if (message.id === undefined) {
                this.onNotification(message.method, message.params);
            } else {
                this.write({id: message.id, error: {code: METHOD_NOT_FOUND, message: "Method not found: " + message.method}});
            }
            return;
        }
        const entry = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (entry === undefined) {
            return;
        }
        if (message.error === undefined) {
            entry.resolve(message.result);
        } else {
            entry.reject(new Error(message.error.message));
        }
    }

    /** @param {object} message */
    write(message) {
        const json = JSON.stringify({jsonrpc: "2.0", ...message});
        this.child.stdin.write(`Content-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}`);
    }

    /** @param {string} method @param {any} params @return {Promise<any>} */
    request(method, params) {
        const id = this.nextId++;
        return new Promise((resolve, reject) => {
            this.pending.set(id, {resolve, reject});
            this.write({id, method, params});
        });
    }

    /** @param {string} method @param {any} params */
    notify(method, params) {
        this.write({method, params});
    }
}

// CONVERSION from LSP JSON to VS Code objects. LSP kind numbers start at 1 and VS Code kind numbers at 0.

/** @param {any} range */
const toRange = (range) => new vscode.Range(range.start.line, range.start.character, range.end.line, range.end.character);

/** @param {any} location */
const toLocation = (location) => new vscode.Location(vscode.Uri.parse(location.uri), toRange(location.range));

// Return a MarkdownString for a string or a MarkupContent
/** @param {any} content */
const toMarkdown = (content) => new vscode.MarkdownString(typeof content === "string" ? content : content.value);

/** @param {any} item */
function toCompletionItem(item) {
    const result = new vscode.CompletionItem(item.label, item.kind === undefined ? undefined : item.kind - 1);
    result.detail = item.detail;
    result.documentation = item.documentation === undefined ? undefined : toMarkdown(item.documentation);
    if (item.insertText !== undefined) {
        result.insertText = item.insertTextFormat === SNIPPET_FORMAT ? new vscode.SnippetString(item.insertText) : item.insertText;
    }
    return result;
}

/** @param {any} symbol @return {any} */
function toSymbol(symbol) {
    const result = new vscode.DocumentSymbol(symbol.name, symbol.detail || "", symbol.kind - 1, toRange(symbol.range), toRange(symbol.selectionRange));
    result.children = (symbol.children || []).map(toSymbol);
    return result;
}

/** @param {any} signature */
function toSignature(signature) {
    const information = new vscode.SignatureInformation(signature.label, signature.documentation === undefined ? undefined : toMarkdown(signature.documentation));
    information.parameters = (signature.parameters || []).map((/** @type {any} */ parameter) => new vscode.ParameterInformation(parameter.label));
    return information;
}

/** @param {any} help */
function toSignatureHelp(help) {
    const result = new vscode.SignatureHelp();
    result.signatures = help.signatures.map(toSignature);
    result.activeSignature = help.activeSignature || 0;
    result.activeParameter = help.activeParameter || 0;
    return result;
}

/** @param {any} edit */
function toWorkspaceEdit(edit) {
    const result = new vscode.WorkspaceEdit();
    /** @param {string} uri @param {any[]} edits */
    const addTextEdits = (uri, edits) => edits.forEach((textEdit) => result.replace(vscode.Uri.parse(uri), toRange(textEdit.range), textEdit.newText));
    Object.entries(edit.changes || {}).forEach(([uri, edits]) => addTextEdits(uri, /** @type {any[]} */ (edits)));
    (edit.documentChanges || []).forEach((/** @type {any} */ change) => {
        if (change.kind === "rename") {
            result.renameFile(vscode.Uri.parse(change.oldUri), vscode.Uri.parse(change.newUri));
        } else {
            addTextEdits(change.textDocument.uri, change.edits);
        }
    });
    return result;
}

// LSP severity 1 to 4 is VS Code severity 0 to 3
/** @param {any} diagnostic */
function toDiagnostic(diagnostic) {
    const result = new vscode.Diagnostic(toRange(diagnostic.range), diagnostic.message, (diagnostic.severity || 1) - 1);
    result.source = diagnostic.source;
    return result;
}

// PROVIDERS

/** @param {any} document @param {any} position */
const positionParams = (document, position) => ({textDocument: {uri: document.uri.toString()}, position: {line: position.line, character: position.character}});

// Return a converter that passes a null result on
/** @param {(result: any) => any} convert */
const unlessNull = (convert) => (/** @type {any} */ result) => (result === null ? null : convert(result));

// Return the registrations of the language features, each of which sends its request through ask
/** @param {(method: string, params: any) => Promise<any>} ask */
function registerProviders(ask) {
    const selector = {language: LANGUAGE};
    return [
        vscode.languages.registerCompletionItemProvider(selector, {
            provideCompletionItems: (/** @type {any} */ document, /** @type {any} */ position) =>
                ask("textDocument/completion", positionParams(document, position))
                    .then((result) => (Array.isArray(result) ? result : result.items).map(toCompletionItem)),
        }, ".", "("),
        vscode.languages.registerHoverProvider(selector, {
            provideHover: (/** @type {any} */ document, /** @type {any} */ position) =>
                ask("textDocument/hover", positionParams(document, position))
                    .then(unlessNull((result) => new vscode.Hover(toMarkdown(result.contents), toRange(result.range)))),
        }),
        vscode.languages.registerSignatureHelpProvider(selector, {
            provideSignatureHelp: (/** @type {any} */ document, /** @type {any} */ position) =>
                ask("textDocument/signatureHelp", positionParams(document, position)).then(unlessNull(toSignatureHelp)),
        }, "(", ","),
        vscode.languages.registerDefinitionProvider(selector, {
            provideDefinition: (/** @type {any} */ document, /** @type {any} */ position) =>
                ask("textDocument/definition", positionParams(document, position))
                    .then(unlessNull((result) => [].concat(result).map(toLocation))),
        }),
        vscode.languages.registerReferenceProvider(selector, {
            provideReferences: (/** @type {any} */ document, /** @type {any} */ position, /** @type {any} */ referenceContext) =>
                ask("textDocument/references", {...positionParams(document, position), context: {includeDeclaration: referenceContext.includeDeclaration}})
                    .then(unlessNull((result) => result.map(toLocation))),
        }),
        vscode.languages.registerRenameProvider(selector, {
            provideRenameEdits: (/** @type {any} */ document, /** @type {any} */ position, /** @type {string} */ newName) =>
                ask("textDocument/rename", {...positionParams(document, position), newName}).then(unlessNull(toWorkspaceEdit)),
        }),
        vscode.languages.registerDocumentSymbolProvider(selector, {
            provideDocumentSymbols: (/** @type {any} */ document) =>
                ask("textDocument/documentSymbol", {textDocument: {uri: document.uri.toString()}}).then(unlessNull((result) => result.map(toSymbol))),
        }),
    ];
}

// DOCUMENT SYNC

// Tell the server about each open Pyxlscript document, with full text, and return the listeners that keep it current
/** @param {Connection} connection */
function syncDocuments(connection) {
    /** @type {Set<string>} */
    const open = new Set();
    /** @param {any} document */
    const uriOf = (document) => document.uri.toString();
    /** @param {any} document */
    const openDocument = (document) => {
        if (document.languageId === LANGUAGE && !open.has(uriOf(document))) {
            open.add(uriOf(document));
            connection.notify("textDocument/didOpen", {textDocument: {uri: uriOf(document), languageId: LANGUAGE, version: document.version, text: document.getText()}});
        }
    };
    vscode.workspace.textDocuments.forEach(openDocument);
    return [
        vscode.workspace.onDidOpenTextDocument(openDocument),
        vscode.workspace.onDidChangeTextDocument((/** @type {any} */ {document, contentChanges}) => {
            if (open.has(uriOf(document)) && contentChanges.length > 0) {
                connection.notify("textDocument/didChange", {textDocument: {uri: uriOf(document), version: document.version}, contentChanges: [{text: document.getText()}]});
            }
        }),
        vscode.workspace.onDidSaveTextDocument((/** @type {any} */ document) => {
            if (open.has(uriOf(document))) {
                connection.notify("textDocument/didSave", {textDocument: {uri: uriOf(document)}});
            }
        }),
        vscode.workspace.onDidCloseTextDocument((/** @type {any} */ document) => {
            if (open.delete(uriOf(document))) {
                connection.notify("textDocument/didClose", {textDocument: {uri: uriOf(document)}});
            }
        }),
    ];
}

// SERVER

// Return the path of the server launcher in the configured quadplay folder, or show an error and return null
function launcherPath() {
    const folder = vscode.workspace.getConfiguration(LANGUAGE).get("quadplayFolder");
    if (!folder) {
        vscode.window.showErrorMessage("Set pyxlscript.quadplayFolder to your quadplay folder to start the Pyxlscript language server.");
        return null;
    }
    const launcher = path.join(folder, "tools", "lsp", process.platform === "win32" ? "lsp_server.cmd" : "lsp_server");
    if (!fs.existsSync(launcher)) {
        vscode.window.showErrorMessage("The Pyxlscript language server is missing: " + launcher);
        return null;
    }
    return launcher;
}

// A .cmd file runs only through the shell
/** @param {string} launcher @return {childProcess.ChildProcessWithoutNullStreams} */
function spawnServer(launcher) {
    return process.platform === "win32" ? /** @type {any} */ (childProcess.spawn(`"${launcher}"`, [], {shell: true})) : childProcess.spawn(launcher);
}

// Ask the server to exit, and kill it when it has not
/** @param {Connection} connection */
function stopServer(connection) {
    connection.request("shutdown", null).then(() => connection.notify("exit", null), () => undefined);
    setTimeout(() => connection.child.kill(), SHUTDOWN_GRACE_MS).unref();
}

/** @param {any} context */
function activate(context) {
    const launcher = launcherPath();
    if (launcher === null) {
        return;
    }
    const output = vscode.window.createOutputChannel("Pyxlscript Language Server");
    const diagnostics = vscode.languages.createDiagnosticCollection(LANGUAGE);
    const child = spawnServer(launcher);
    child.stderr.on("data", (chunk) => output.append(chunk.toString()));
    const connection = new Connection(child, (method, params) => {
        if (method === "textDocument/publishDiagnostics") {
            diagnostics.set(vscode.Uri.parse(params.uri), params.diagnostics.map(toDiagnostic));
        }
    });
    const ready = connection.request("initialize", INITIALIZE_PARAMS).then(() => connection.notify("initialized", {}));
    context.subscriptions.push(
        output,
        diagnostics,
        ...registerProviders((method, params) => ready.then(() => connection.request(method, params))),
        {dispose: () => stopServer(connection)},
    );
    ready.then(() => context.subscriptions.push(...syncDocuments(connection)), (error) => vscode.window.showErrorMessage(error.message));
}

module.exports = {activate};
