/// <reference path="api_index.js" />
/// <reference path="calls.js" />
/// <reference path="definitions.js" />
/// <reference path="protocol.js" />
/// <reference path="lsp_server.js" />
/// <reference path="navigate.js" />
// Completion, hover, and signature help. Defines the global `Assist`. Each function takes the server state, then the params.

"use strict";

const Assist = (function () {
    // LSP CompletionItemKind of API entries, of Definitions.scan kinds, and of an object key
    const COMPLETION_KIND = Object.freeze({function: 3, property: 10, keyword: 14, constant: 21});
    const GAME_COMPLETION_KIND = Object.freeze({function: 3, variable: 6, parameter: 6, mode: 9, section: 14, constant: 21, asset: 21});
    const FIELD_COMPLETION_KIND = 5;
    // LSP InsertTextFormat.Snippet
    const SNIPPET_FORMAT = 2;
    const ENTRY_SEPARATOR = "\n\n---\n\n";

    // Return the index in line of UTF-16 offset `character`, clamped to the line ends. An offset inside a surrogate pair maps to
    // the index after the pair.
    /** @param {string} line @param {number} character @return {number} */
    function indexAt(line, character) {
        const index = Math.max(0, Math.min(character, line.length));
        return index > 0 && /[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(line.slice(index - 1, index + 1)) ? index + 1 : index;
    }

    // Return [start, end] of the first identifier match in `line` with start <= index <= end, else [index, index]. A match right
    // after a digit is the tail of a number.
    /** @param {RegExp} identifier @param {string} line @param {number} index @return {[number, number]} */
    function wordSpan(identifier, line, index) {
        for (const match of line.matchAll(new RegExp(identifier.source, "g"))) {
            const start = /** @type {number} */ (match.index);
            if (start > index) {
                break;
            }
            const end = start + match[0].length;
            if (end >= index && !/\d/.test(line.charAt(start - 1))) {
                return [start, end];
            }
        }
        return [index, index];
    }

    // Return [name, subscripted] for `NAME` or `NAME[...]` before the dot at index `dot`, else null. A name after another dot is a
    // member chain and has no receiver.
    /** @param {RegExp} identifier @param {string} line @param {number} dot @return {[string, boolean] | null} */
    function receiverBefore(identifier, line, dot) {
        let end = dot;
        let subscripted = false;
        while (end > 0 && line[end - 1] === "]") {
            let depth = 0;
            end -= 1;
            while (end >= 0) {
                depth += (line[end] === "]" ? 1 : 0) - (line[end] === "[" ? 1 : 0);
                if (depth === 0) {
                    break;
                }
                end -= 1;
            }
            if (end < 0) {
                return null;
            }
            subscripted = true;
        }
        const [begin, finish] = wordSpan(identifier, line, end);
        return begin === end || finish !== end || Calls.memberDot(line, begin) !== null ? null : [line.slice(begin, end), subscripted];
    }

    /** @param {any[]} entries @return {string} */
    function hoverMarkdown(entries) {
        return entries.map((entry) => `\`\`\`pyxlscript\n${entry.signature}\n\`\`\`\n\n${entry.description}`).join(ENTRY_SEPARATOR);
    }

    /** @param {any[]} entries @return {string} */
    function descriptionMarkdown(entries) {
        return entries.map((entry) => entry.description).join(ENTRY_SEPARATOR);
    }

    // Return the snippet `name(${1:p1}, ${2:p2})` that inserts a call with a placeholder per parameter
    /** @param {string} name @param {string[]} parameters @return {string} */
    function callSnippet(name, parameters) {
        return name + "(" + parameters.map((parameter, position) => "${" + (position + 1) + ":" + parameter + "}").join(", ") + ")";
    }

    // Return the snippet of the first function entry whose parameters are not just `args`, else null
    /** @param {string} name @param {any[]} entries @return {string | null} */
    function builtinSnippet(name, entries) {
        for (const entry of entries) {
            const parameters = entry.kind === "function" ? ApiIndex.parameters(entry.signature) : ["args"];
            if (parameters.join() !== "args") {
                return callSnippet(name, parameters.map(ApiIndex.parameterName));
            }
        }
        return null;
    }

    /** @param {string} text @return {{insertText: string, insertTextFormat: number}} */
    function snippetFields(text) {
        return {insertText: text, insertTextFormat: SNIPPET_FORMAT};
    }
    // Return [text of the line, index in it of the position, line number, uri, character] for a position request
    /** @param {any} state @param {any} params @return {[string, number, number, string, number]} */
    function locate(state, params) {
        Server.requireInitialized(state);
        Server.requireObject(params);
        const uri = Server.dig(params, "textDocument", "uri");
        if (!state.documents.has(uri)) {
            throw new Protocol.RpcError(Protocol.INVALID_PARAMS, `document is not open: ${uri}`);
        }
        const lines = state.documents.get(uri).split(Definitions.LINE_BREAK);
        const number = Server.dig(params, "position", "line");
        const character = Server.dig(params, "position", "character");
        if (!(number >= 0 && number < lines.length)) {
            throw new Protocol.RpcError(Protocol.INVALID_PARAMS, `line ${number} is outside the document`);
        }
        return [lines[number], indexAt(lines[number], character), number, uri, character];
    }

    // Return the innermost visible declaration of `name` at `row`, nearest above the row, else null
    /** @param {any} state @param {string} uri @param {number} row @param {string} name @return {any} */
    function declaration(state, uri, row, name) {
        for (const tier of Navigate.visible(state, uri, row)) {
            const declared = tier.filter((/** @type {any} */ item) => item.name === name);
            if (declared.length > 0) {
                return Navigate.nearest(declared, row);
            }
        }
        return null;
    }

    // Return the sorted keys of the object literal that declares the receiver, the name of the documented API object that it
    // names, or null for an unknown type or a subscripted receiver
    /** @param {any} state @param {string} line @param {number} dot @param {string} uri @param {number} row */
    function receiverType(state, line, dot, uri, row) {
        const receiver = receiverBefore(Navigate.identifier(state), line, dot);
        if (receiver === null) {
            return null;
        }
        const item = declaration(state, uri, row, receiver[0]);
        if (item !== null) {
            return receiver[1] || !item.fields ? null : [...item.fields].sort();
        }
        return state.objects.has(receiver[0]) ? receiver[0] : null;
    }

    // Return the parameter names of the game function `item` in source order
    /** @param {any} state @param {string} uri @param {any} item */
    function parameterNames(state, uri, item) {
        const [here, others] = Navigate.definitionsOf(state, uri);
        return [here, ...others].flat()
            .filter((/** @type {any} */ record) => record.kind === "parameter" && record.file === item.file && record.scope === item.name &&
                    item.line <= record.line && record.line <= item.end_line)
            .sort((/** @type {any} */ a, /** @type {any} */ b) => (a.line - b.line) || (a.character - b.character))
            .map((/** @type {any} */ record) => record.name);
    }

    // Return the CompletionItem of a game definition
    /** @param {any} state @param {string} uri @param {any} item */
    function gameItem(state, uri, item) {
        const result = {
            label: item.name,
            kind: Server.kindNumber(GAME_COMPLETION_KIND, item.kind),
            detail: item.scope === "global" ? item.kind : item.kind + " in " + item.scope,
        };
        const snippet = state.snippetSupport && item.kind === "function" ? callSnippet(item.name, parameterNames(state, uri, item)) : null;
        return snippet === null ? result : Object.assign(result, snippetFields(snippet));
    }

    // Return the CompletionItem of a built-in name
    /** @param {any} state @param {string} name @param {any[]} entries */
    function builtInItem(state, name, entries) {
        const result = {
            label: name,
            kind: Server.kindNumber(COMPLETION_KIND, entries[0].kind),
            detail: entries.map((entry) => entry.signature).join("\n"),
            documentation: {kind: "markdown", value: descriptionMarkdown(entries)},
        };
        const snippet = state.snippetSupport ? builtinSnippet(name, entries) : null;
        return snippet === null ? result : Object.assign(result, snippetFields(snippet));
    }

    /** @param {[string, string][]} fields [name, detail] @param {string} prefix */
    const fieldItems = (fields, prefix) => ({
        isIncomplete: false,
        items: fields.filter(([key]) => key.startsWith(prefix)).map(([key, detail]) => ({label: key, kind: FIELD_COMPLETION_KIND, detail})),
    });

    /** @param {any} state @param {any} params */
    function completion(state, params) {
        const [line, index, number, uri, character] = locate(state, params);
        if (Definitions.inCommentOrString(state.documents.get(uri), number, character)) {
            return {isIncomplete: false, items: []};
        }
        const [start] = wordSpan(Navigate.identifier(state), line, index);
        const dot = Calls.memberDot(line, start);
        const prefix = line.slice(start, index);
        /** @type {[Map<string, any[]>, string[]]} */
        let [table, names] = dot === null ? [state.index, state.names] : [state.members, state.memberNames];
        if (dot === null) {
            // A key of the object argument of a call: the fields are the parameters of the other overloads
            const masked = Definitions.mask(state.documents.get(uri)).split(Definitions.LINE_BREAK);
            const name = Calls.objectCall(masked, Navigate.identifier(state), number, character);
            const fields = name === null ? null : Calls.objectFields(state.index.get(name) || []);
            if (fields !== null) {
                return fieldItems(fields, prefix);
            }
        } else {
            const type = receiverType(state, line, dot, uri, number);
            if (Array.isArray(type)) {
                return fieldItems(type.map((key) => [key, "field"]), prefix);
            }
            if (type !== null) {
                [table, names] = state.objects.get(type);
            }
        }
        /** @type {any[]} */
        const items = [];
        const gameNames = new Set();
        for (const tier of dot === null ? Navigate.visible(state, uri, number) : []) {
            for (const item of [...tier].sort((/** @type {any} */ a, /** @type {any} */ b) => (a.name < b.name ? -1 : Number(a.name > b.name)))) {
                if (item.name.startsWith(prefix) && !gameNames.has(item.name)) {
                    gameNames.add(item.name);
                    items.push(gameItem(state, uri, item));
                }
            }
        }
        for (const name of names.filter((key) => key.startsWith(prefix) && !gameNames.has(key))) {
            items.push(builtInItem(state, name, /** @type {any[]} */ (table.get(name))));
        }
        return {isIncomplete: false, items};
    }

    /** @param {any} state @param {any} params */
    function hover(state, params) {
        const [line, index, number, uri, character] = locate(state, params);
        if (Definitions.inCommentOrString(state.documents.get(uri), number, character)) {
            return null;
        }
        const [start, end] = wordSpan(Navigate.identifier(state), line, index);
        const entries = (Calls.memberDot(line, start) === null ? state.index : state.members).get(line.slice(start, end));
        if (entries === undefined) {
            return null;
        }
        return {
            contents: {kind: "markdown", value: hoverMarkdown(entries)},
            range: {start: {line: number, character: start}, end: {line: number, character: end}},
        };
    }

    // Return the signatures of the function whose call is open at the position, with the parameter after its top-level commas
    // active. A game function hides the built-in of the same name.
    /** @param {any} state @param {any} params */
    function signatureHelp(state, params) {
        const [, , number, uri, character] = locate(state, params);
        const masked = Definitions.mask(state.documents.get(uri)).split(Definitions.LINE_BREAK);
        const call = Calls.openCall(masked, Navigate.identifier(state), number, character);
        if (call === null) {
            return null;
        }
        const [name, commas, callRow] = call;
        const item = declaration(state, uri, callRow, name);
        const names = item !== null && item.kind === "function" ? parameterNames(state, uri, item) : null;
        const signatures = names === null ? Calls.signatures(state.index.get(name) || [])
            : [{label: name + "(" + names.join(", ") + ")", parameters: names.map((parameter) => ({label: parameter}))}];
        return signatures.length === 0 ? null : {signatures, activeSignature: 0, activeParameter: commas};
    }

    return {locate, completion, hover, signatureHelp};
})();
