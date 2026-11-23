/// <reference path="api_index.js" />
// Find the call that is open at a position of a Pyxlscript document, for signature help and object-argument fields.
//
// Pass `lines` as the document after `Definitions.mask`, split at line breaks, so that strings and comments are blank and
// every column is a UTF-16 column. `identifier` is a RegExp of the compiler's identifier pattern. Depends on ApiIndex.

"use strict";

/** @typedef {{name: string, kind: string, signature: string, description: string, file: string, line: number}} ApiEntry */

const Calls = (function () {
    // Return [row, column, commas, colon] of the innermost bracket that is open at (row, column), else null.
    // `commas` counts the commas between that bracket and the position, outside nested brackets. `colon` is true when a `:`
    // outside nested brackets follows the last of those commas, or the bracket when there is none.
    /** @param {string[]} lines @param {number} row @param {number} column @return {[number, number, number, boolean] | null} */
    function openBracket(lines, row, column) {
        let commas = 0;
        let colon = false;
        let depth = 0;
        let currentRow = row;
        let currentColumn = column;
        while (currentRow >= 0) {
            const line = lines[currentRow];
            for (let index = Math.min(currentColumn, line.length) - 1; index >= 0; --index) {
                const character = line[index];
                if (")]}".includes(character)) {
                    ++depth;
                } else if ("([{".includes(character)) {
                    if (depth === 0) {
                        return [currentRow, index, commas, colon];
                    }
                    --depth;
                } else if (depth === 0 && character === ",") {
                    ++commas;
                } else if (depth === 0 && character === ":" && commas === 0) {
                    colon = true;
                }
            }
            --currentRow;
            currentColumn = currentRow >= 0 ? lines[currentRow].length : 0;
        }
        return null;
    }

    // Return the index of the member-access dot before the identifier at `start`, else null.
    // Spaces and tabs may separate the dot from the identifier. The spread operator `...` is excluded.
    /** @param {string} line @param {number} start @return {number | null} */
    function memberDot(line, start) {
        const before = line.slice(0, start).replace(/[ \t]+$/, "");
        if (before.endsWith(".") && !before.endsWith("...")) {
            return before.length - 1;
        }
        return null;
    }

    // Return the name that ends right before the bracket at `column`, else null.
    // A name after a member dot is a member, and a match right after a digit is the tail of a number; both return null.
    /** @param {RegExp} identifier @param {string} line @param {number} column @return {string | null} */
    function calledName(identifier, line, column) {
        const end = column;
        let start = end;
        const matcher = new RegExp(identifier.source, "g");
        for (const match of line.slice(0, end).matchAll(matcher)) {
            if (match.index + match[0].length === end) {
                start = match.index;
            }
        }
        if (start === end || memberDot(line, start) !== null || (start > 0 && line[start - 1] >= "0" && line[start - 1] <= "9")) {
            return null;
        }
        return line.slice(start, end);
    }

    // Return [function name, commas before the position, row of the `(`] of the call whose `(` is open at (row, column), else null.
    /** @param {string[]} lines @param {RegExp} identifier @param {number} row @param {number} column @return {[string, number, number] | null} */
    function openCall(lines, identifier, row, column) {
        const found = openBracket(lines, row, column);
        if (found === null || lines[found[0]][found[1]] !== "(") {
            return null;
        }
        const name = calledName(identifier, lines[found[0]], found[1]);
        return name === null ? null : [name, found[2], found[0]];
    }

    // Return the function name when (row, column) is in a key of a `{` that is the first argument of a call, else null.
    /** @param {string[]} lines @param {RegExp} identifier @param {number} row @param {number} column @return {string | null} */
    function objectCall(lines, identifier, row, column) {
        const brace = openBracket(lines, row, column);
        if (brace === null || lines[brace[0]][brace[1]] !== "{" || brace[3]) {
            return null;
        }
        const paren = openBracket(lines, brace[0], brace[1]);
        if (paren === null || paren[2] !== 0 || lines[paren[0]][paren[1]] !== "(") {
            return null;
        }
        const between = paren[0] === brace[0] ? lines[paren[0]].slice(paren[1] + 1, brace[1]) : lines[paren[0]].slice(paren[1] + 1);
        if (between.trim() !== "") {
            return null;
        }
        return calledName(identifier, lines[paren[0]], paren[1]);
    }

    // Return the SignatureInformation of each function entry, in manual order.
    /** @param {ApiEntry[]} entries @return {{label: string, parameters: {label: string}[]}[]} */
    function signatures(entries) {
        return entries.filter((entry) => entry.kind === "function").map((entry) => ({
            label: entry.signature,
            parameters: ApiIndex.parameters(entry.signature).map((/** @type {string} */ parameter) => ({label: parameter})),
        }));
    }

    // Return [name, parameter] of each field of a function that has a `name(args)` overload, else null.
    // The fields are the parameters of its other overloads, in manual order, each name once.
    /** @param {ApiEntry[]} entries @return {[string, string][] | null} */
    function objectFields(entries) {
        /** @type {string[][]} */
        const lists = entries.filter((entry) => entry.kind === "function").map((entry) => ApiIndex.parameters(entry.signature));
        const isArgs = (/** @type {string[]} */ parameters) => parameters.length === 1 && parameters[0] === "args";
        if (!lists.some(isArgs)) {
            return null;
        }
        /** @type {Map<string, string>} */
        const fields = new Map();
        for (const parameters of lists) {
            if (!isArgs(parameters)) {
                for (const parameter of parameters) {
                    const name = ApiIndex.parameterName(parameter);
                    if (!fields.has(name)) {
                        fields.set(name, parameter);
                    }
                }
            }
        }
        return Array.from(fields.entries());
    }

    return {memberDot, openCall, objectCall, signatures, objectFields};
})();
