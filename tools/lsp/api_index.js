/// <reference path="node_api.js" />
// Index of the built-in names in doc/api.md.html and doc/manual.md.html. Defines the global `ApiIndex`.
// `buildIndex(root)` returns a Map from name to its entries {name, kind, signature, description}, in manual order. A later
// source adds only names that no earlier source defines. The sources, in order:
// 1. api.md.html definitions: a headword line of one backtick span, then a ": " line. All are kept; a dotless name followed
//    by "[" is skipped. Kind: function for "(" after the name, keyword for a trailing colon, else property.
// 2. api.md.html table rows under the headings Gamepads and Touch: property.
// 3. manual.md.html word operators: keyword. 4. its "Symbol | ASCII | Value" table and 5. "Literal | Meaning" table: constant.
// 6. manual.md.html Reserved Words list: keyword.
// `buildMemberIndex(index)` maps the text after the last dot of each dotted name to the entries of those names.

"use strict";

const ApiIndex = (() => {
    const HEADWORD = /^`([A-Za-z_][A-Za-z_0-9.]*)(.*)`$/;
    const API_ROW = /^(?:`|<code>)([A-Za-z_][A-Za-z_0-9.]*)(?:`|<\/code>)\s*\|([^|]*)\|(.*)$/;
    const WORD_LIST = /^\s*`[^`]+`(?:,\s*`[^`]+`)*[,.]?\s*$/;
    const WORD = /`([^`]+)`/g;
    const IDENTIFIER = /`([A-Za-z_][A-Za-z_0-9]*)`/g;
    const HEADING = /^#{1,6} /;
    const BLANK = /^\s*$/;

    /** @param {string} text @param {RegExp} pattern */
    const words = (text, pattern) => Array.from(text.matchAll(pattern), (match) => match[1]);

    // Return the lines after a line that `open` matches, up to a line that `close` matches
    /** @param {string[]} lines @param {RegExp} open @param {RegExp} close */
    function between(lines, open, close) {
        let inside = false;
        return lines.filter((text) => {
            inside = inside && !close.test(text);
            if (open.test(text)) {
                inside = true;
                return false;
            }
            return inside;
        });
    }

    // Return the text of the ": " line at lines[start] and the indented or blank lines after it
    /** @param {string[]} lines @param {number} start */
    function describe(lines, start) {
        const text = [lines[start].slice(2)];
        for (let number = start + 1; number < lines.length && /^( |$)/.test(lines[number]); ++number) {
            text.push(lines[number].replace(/^ {1,2}/, ""));
        }
        return text.join("\n").trim();
    }

    /** @param {string} rest The text after the name in a headword */
    function kindOf(rest) {
        if (rest.startsWith("(")) {
            return "function";
        }
        return rest.endsWith(":") ? "keyword" : "property";
    }

    /** @param {string} root */
    function buildIndex(root) {
        /** @type {Map<string, {name: string, kind: string, signature: string, description: string}[]>} */
        const index = new Map();
        // A name that has entries takes another only when `extend` is true
        /** @param {string[]} fields [name, kind, signature, description] @param {boolean} [extend] */
        function add(fields, extend = false) {
            const [name, kind, signature, description] = fields;
            const entry = {name, kind, signature, description};
            const found = index.get(name);
            if (found === undefined) {
                index.set(name, [entry]);
            } else if (extend) {
                found.push(entry);
            }
        }
        // Add the entries that `rows` makes from each line of `lines` between `open` and `close`
        /** @param {string[]} lines @param {RegExp} open @param {RegExp} close @param {(text: string) => string[][]} rows */
        const scan = (lines, open, close, rows) => between(lines, open, close).forEach((text) => rows(text).forEach((fields) => add(fields)));
        /** @param {string} path @return {string[]} */
        const read = (path) => NodeApi.fs.readFileSync(root + "/" + path, "utf8").split(/\r?\n/);

        const api = read("doc/api.md.html");
        api.forEach((text, number) => {
            const [, name, rest] = HEADWORD.exec(text) || ["", "", ""];
            if (name !== "" && (api[number + 1] || "").startsWith(": ") && (name.includes(".") || !rest.startsWith("["))) {
                add([name, kindOf(rest), text.slice(1, -1), describe(api, number + 1)], true);
            }
        });
        scan(api, /^#{1,6} +(?:Gamepads|Touch) *$/, HEADING, (text) => {
            const row = API_ROW.exec(text);
            return row ? [[row[1], "property", `${row[1]} : ${row[2].trim()}`, row[3].trim()]] : [];
        });

        const manual = read("doc/manual.md.html");
        scan(manual, /^#{1,6} +Operators *$/, HEADING, (text) => {
            const [ascii, , ...meaning] = text.split("|");
            return meaning.length === 0 ? [] : words(ascii, IDENTIFIER).map((word) => [word, "keyword", ascii.replace(/`/g, "").trim(), meaning.join("|").trim()]);
        });
        // A separator row has no backticked word
        scan(manual, /^Symbol +\| ASCII +\| Value *$/, BLANK, (text) => {
            const [symbol, ascii, ...value] = text.split("|");
            const signature = [symbol, ascii].map((cell) => cell.trim()).filter((cell) => cell !== "").join(" or ").replace(/`/g, "");
            return words(symbol, WORD).concat(words(ascii, IDENTIFIER)).map((name) => [name, "constant", signature, value.join("|").trim()]);
        });
        scan(manual, /^Literal +\| Meaning *$/, BLANK, (text) => {
            const [literal, ...meaning] = text.split("|");
            return words(literal, WORD).map((name) => [name, "constant", name, meaning.join("|").trim()]);
        });
        scan(manual, /^#{1,6} +Reserved Words *$/, HEADING, (text) => WORD_LIST.test(text) ? words(text, WORD).map((word) => [word, "keyword", word, "Reserved word."]) : []);
        return index;
    }

    /** @param {Map<string, any[]>} index @return {Map<string, any[]>} */
    function buildMemberIndex(index) {
        const members = new Map();
        for (const [name, entries] of index) {
            const member = name.slice(name.lastIndexOf(".") + 1);
            if (member !== name) {
                members.set(member, (members.get(member) || []).concat(entries));
            }
        }
        return members;
    }

    // Return the parameters of the signature `name(...)`, each with its default
    /** @param {string} signature @return {string[]} */
    function parameters(signature) {
        const text = signature.slice(signature.indexOf("(") + 1);
        let depth = 0;
        let start = 0;
        /** @type {string[]} */
        const pieces = [];
        // A string token keeps its commas and brackets out of the count; an unclosed string runs to the end of the text
        for (const {0: token, index} of text.matchAll(/"[^"]*"?|[()[\]{},]/g)) {
            if ("([{".includes(token)) {
                ++depth;
            } else if (")]}".includes(token) && depth > 0) {
                --depth;
            } else if (depth === 0 && (token === "," || token === ")")) {
                pieces.push(text.slice(start, index).trim());
                if (token === ")") {
                    return pieces.length === 1 && pieces[0] === "" ? [] : pieces;
                }
                start = index + 1;
            }
        }
        throw new Error("unclosed parameter list: " + signature);
    }

    /** @param {string} parameter @return {string} The text before the first whitespace or `=` */
    function parameterName(parameter) {
        return parameter.split(/[\s=]/, 1)[0];
    }

    return {buildIndex, buildMemberIndex, parameters, parameterName};
})();
