/// <reference path="calls.js" />
/// <reference path="browser_globals.js" />
/// <reference path="../../console/WorkJSON.js" />
/// <reference path="../../console/vendor/vectorify.js" />
/// <reference path="../../console/quadplay-load.js" />
/// <reference path="../../console/pyxlscript-compiler.js" />
// Scanner for the names that a game declares. Defines the global `Definitions`.
// `scan(url, text, identifier)` returns one entry per declared name:
// {name, kind, file, line, character, scope, end_line?, fields?}. `identifier` comes from `identifierRegex()`.
// - kind: mode, asset, constant, variable, function, parameter, or section
// - line, character: 0-based, in UTF-16 units
// - scope: "global", a mode, "{mode}.{section}", or the enclosing def
// - end_line: last nonblank line of the block that the entry opens or limits; absent at the top level
// - fields: top-level keys of the object literal that a let or const is assigned
// `uses(text, identifier)` serves find references and rename.
// A .game.json yields modes, assets, and constants. Another file is a mode file when its first line is the mode name and
// its second line underlines it. Lines are matched one at a time with strings and comments masked, so a broken line hides
// only its own names.

"use strict";

const Definitions = (function () {
    const LINE_BREAK = /\r\n|\n|\r/;
    const LIST_HEADER = /(?:for|with)(?![A-Za-z0-9_])/y;
    const BLOCK_KEYWORD = /(?:else[ \t]+if|if|else|while|until|local|preserving_transform|for|with)(?![A-Za-z0-9_])/y;
    // Strings, line comments, and block comments
    const MASKED = /\/\/[^\r\n]*|\/\*.*?(?:\*\/|$)|"(?:\\.|[^"\\\r\n])*(?:"|(?=[\r\n])|$)/gs;
    // Separator between the names of a with or for-in
    const IN = "(?:[ \\t]+in[ \\t]+|[ \\t]*[∈∊][ \\t]*)";
    const GAME_JSON_KINDS = new Map([["assets", "asset"], ["constants", "constant"]]);
    // Line breaks, comments, strings, and JSON structure characters
    const JSON_TOKEN = /(?<break>\r\n|\n|\r)|\/\/[^\r\n]*|(?<block>\/\*.*?(?:\*\/|$))|"(?<string>(?:\\[^\r\n]|[^"\\\r\n])*)"?|(?<punctuation>[{}[\]:,])|[^\s"{}[\]:,/]+|[^\S\r\n]+|\//gs;

    /** @type {Map<string, any>} */
    const rulesByPattern = new Map();

    /** @type {(text: string) => string} */
    const lstrip = (text) => text.replace(/^[ \t]+/, "");
    /** @type {(text: string) => string} */
    const rstrip = (text) => text.replace(/[ \t]+$/, "");

    // Return the regexps for an identifier pattern. A name ends before a digit or the start of another identifier.
    /** @param {string} pattern @return {any} */
    function rules(pattern) {
        let found = rulesByPattern.get(pattern);
        if (found === undefined) {
            const end = "(?!(?:" + pattern + ")|[0-9])";
            const ident = "(?:" + pattern + ")" + end;
            const name = "(" + pattern + ")" + end;
            const names = "(" + ident + "(?:[ \\t]*,[ \\t]*" + ident + ")*)";
            /** @type {(source: string) => RegExp} */
            const sticky = (source) => new RegExp(source, "yd");
            /** @type {(source: string, flags?: string) => RegExp} */
            const whole = (source, flags = "") => new RegExp("^(?:" + source + ")$", "d" + flags);
            found = {
                identifier: new RegExp(ident, "g"),
                modeHeader: whole("[ \\t]*" + name + "[ \\t]*"),
                definition: sticky("def[ \\t]+" + name + "[ \\t]*\\("),
                declaration: sticky("(let|const)[ \\t]+" + name),
                withNames: sticky("with[ \\t]+" + names + IN),
                forChain: sticky("for[ \\t]+" + names + IN + name + IN),
                forIn: sticky("for[ \\t]+" + name + "(?:[ \\t]+at[ \\t]+" + name + ")?" + IN),
                parameter: whole(name + "(?:[ \\t]+default(?![A-Za-z0-9_]).*)?", "s"),
                field: sticky(name + "[ \\t]*:(?!:)"),
                objectStart: sticky("[ \\t]*=[ \\t]*\\{"),
            };
            rulesByPattern.set(pattern, found);
        }
        return found;
    }

    // Match a sticky regexp at `start`, as if the text ended at `end`
    /** @param {RegExp} regex @param {string} text @param {number} start @param {number} [end] @return {RegExpExecArray | null} */
    function matchAt(regex, text, start, end) {
        regex.lastIndex = start;
        return regex.exec(end === undefined ? text : text.slice(0, end));
    }

    // Return the [start, end] of a capture group of a match made with the d flag
    /** @param {RegExpExecArray} match @param {number} group @return {number[]} */
    const span = (match, group) => /** @type {any} */ (match).indices[group];

    // Blank strings and comments; every column of the result is a UTF-16 column of text. Astral characters outside them become two spaces.
    /** @param {string} text @param {string} fill @return {string} */
    function masked(text, fill) {
        /** @type {(text: string) => string} */
        const blank = (part) => part.replace(/[^\r\n]/g, fill);
        return text.replace(MASKED, (/** @type {string} */ found) => {
            if (found[0] !== '"') {
                return blank(found);
            }
            const closed = found.length > 1 && found.endsWith('"');
            return '"' + blank(closed ? found.slice(1, -1) : found.slice(1)) + (closed ? '"' : "");
        }).replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, "  ");
    }

    /** @param {string} text @return {string} */
    const mask = (text) => masked(text, " ");

    // Return whether the character before UTF-16 position (line, character) is in a comment or inside a string
    /** @param {string} text @param {number} line @param {number} character @return {boolean} */
    function inCommentOrString(text, line, character) {
        const lines = masked(text, "\0").split(LINE_BREAK);
        return line >= 0 && line < lines.length && character > 0 && character <= lines[line].length && lines[line][character - 1] === "\0";
    }

    // Return the bracket depth after character c
    /** @param {number} depth @param {string} c @return {number} */
    function bump(depth, c) {
        if ("([{".includes(c)) {
            return depth + 1;
        }
        return ")]}".includes(c) ? Math.max(0, depth - 1) : depth;
    }

    // Return the [begin, end] of each statement in line[start:end], split at `;` outside brackets
    /** @param {string} line @param {number} start @param {number} end @return {number[][]} */
    function splitStatements(line, start, end) {
        const spans = [];
        let begin = start;
        let depth = 0;
        for (let index = start; index <= end; ++index) {
            const c = index < end ? line[index] : ";";
            if (index === end || (c === ";" && depth === 0)) {
                while (begin < index && " \t".includes(line[begin])) {
                    ++begin;
                }
                if (begin < index) {
                    spans.push([begin, index]);
                }
                begin = index + 1;
            } else {
                depth = bump(depth, c);
            }
        }
        return spans;
    }

    // Return the index of the first `:` outside brackets in line[start:end], or -1
    /** @param {string} line @param {number} start @param {number} end @return {number} */
    function headerColon(line, start, end) {
        let depth = 0;
        for (let index = start; index < end; ++index) {
            if (line[index] === ":" && depth === 0) {
                return index;
            }
            depth = bump(depth, line[index]);
        }
        return -1;
    }

    // Read a parameter list from line[start:end]. Return the [name, column] of each parameter, the index of the `)` that
    // closes the list or -1, and whether every nonempty entry is a parameter with an optional `default` expression.
    /** @param {any} rule @param {string} line @param {number} start @param {number} end @return {{found: [string, number][], close: number, onlyParameters: boolean}} */
    function parameters(rule, line, start, end) {
        /** @type {[string, number][]} */
        const found = [];
        let onlyParameters = true;
        let depth = 0;
        let segment = start;
        for (let index = start; index <= end; ++index) {
            const c = index < end ? line[index] : "";
            if (c !== "" && "([{".includes(c)) {
                ++depth;
            } else if (c !== "" && ")]}".includes(c) && depth > 0) {
                --depth;
            } else if (c === "" || c === "," || c === ")") {
                const text = line.slice(segment, index);
                const stripped = rstrip(lstrip(text));
                const match = stripped === "" ? null : rule.parameter.exec(stripped);
                if (match !== null) {
                    found.push([match[1], segment + text.length - lstrip(text).length]);
                } else if (stripped !== "") {
                    onlyParameters = false;
                }
                if (c === ")") {
                    return {found, close: index, onlyParameters};
                }
                segment = index + 1;
            }
        }
        return {found, close: -1, onlyParameters};
    }

    // Return the top-level keys of the object literal whose `{` is at lines[number][column]. The literal may end on a later
    // line or at the end of the file. A spread, a computed key, and a key in a nested bracket are not top-level keys.
    /** @param {any} rule @param {string[]} lines @param {number} number @param {number} column @return {string[]} */
    function objectFields(rule, lines, number, column) {
        /** @type {string[]} */
        const fields = [];
        let depth = 0;
        let itemStart = false;
        for (let row = number; row < lines.length; ++row) {
            const line = lines[row];
            let index = row === number ? column : 0;
            while (index < line.length) {
                const c = line[index];
                if (" \t".includes(c)) {
                    ++index;
                } else if (depth === 1 && itemStart) {
                    itemStart = false;
                    const match = matchAt(rule.field, line, index);
                    if (match !== null) {
                        fields.push(match[1]);
                        index = span(match, 1)[1];
                    }
                } else {
                    if ("([{".includes(c)) {
                        itemStart = ++depth === 1;
                    } else if (")]}".includes(c)) {
                        if (--depth === 0) {
                            return fields;
                        }
                    } else {
                        itemStart = depth === 1 && c === ",";
                    }
                    ++index;
                }
            }
        }
        return fields;
    }

    // Return the [name, column] of the variable of a counting `for` in line[begin:end], or null. The variable is the whole
    // expression left of the only comparison, or between the first two comparisons.
    /** @param {any} rule @param {string} line @param {number} begin @param {number} end @return {[string, number] | null} */
    function countVariable(rule, line, begin, end) {
        const colon = headerColon(line, begin, end);
        const stop = colon < 0 ? end : colon;
        /** @type {number[]} */
        const operators = [];
        let depth = 0;
        for (let index = begin + 3; index < stop && operators.length < 2; ++index) {
            if (depth === 0 && "<≤".includes(line[index])) {
                operators.push(index);
            }
            depth = bump(depth, line[index]);
        }
        if (operators.length === 0) {
            return null;
        }
        const first = operators.length === 1 ? begin + 3 : operators[0] + (line.startsWith("<=", operators[0]) ? 2 : 1);
        const match = rule.modeHeader.exec(line.slice(first, operators[operators.length - 1]));
        return match === null ? null : [match[1], first + span(match, 1)[0]];
    }

    /** @typedef {{indent: number, name: string | null, entries: any[]}} Block */

    /** @param {any[]} entries @param {number} last */
    function setEnd(entries, last) {
        for (const entry of entries) {
            entry.end_line = last;
        }
    }

    // State of one scan of a Pyxlscript file
    class FileScan {
        /** @param {any} rule @param {string} url @param {string[]} lines @param {string | null} mode */
        constructor(rule, url, lines, mode) {
            this.rules = rule;
            this.url = url;
            this.lines = lines;
            this.mode = mode;
            /** @type {string | null} */
            this.section = null;
            /** @type {Block[]} */
            this.blocks = [];
            // Entries that the open section ends; null before the first section
            /** @type {any[] | null} */
            this.sectionEntries = null;
            /** @type {any} */
            this.modeEntry = null;
            /** @type {any[]} */
            this.found = [];
            // [index, line, column] of each piece of a header joined from several lines
            /** @type {number[][]} */
            this.pieces = [];
        }

        /** @return {string} */
        scope() {
            for (let index = this.blocks.length - 1; index >= 0; --index) {
                if (this.blocks[index].name !== null) {
                    return /** @type {string} */ (this.blocks[index].name);
                }
            }
            if (this.mode === null) {
                return "global";
            }
            return this.section === null ? this.mode : this.mode + "." + this.section;
        }

        // Add an entry. With attach, the innermost open block or else the open section sets its end_line.
        /** @param {string} name @param {string} kind @param {number} line @param {number} character @param {string | null} [scope] @param {boolean} [attach] @return {any} */
        add(name, kind, line, character, scope = null, attach = true) {
            let entryLine = line;
            let entryCharacter = character;
            for (let index = this.pieces.length - 1; index >= 0; --index) {
                const [start, pieceLine, column] = this.pieces[index];
                if (character >= start) {
                    entryLine = pieceLine;
                    entryCharacter = column + character - start;
                    break;
                }
            }
            const entry = {name, kind, file: this.url, line: entryLine, character: entryCharacter, scope: scope === null ? this.scope() : scope};
            const owner = this.blocks.length > 0 ? this.blocks[this.blocks.length - 1].entries : this.sectionEntries;
            if (attach && owner !== null) {
                owner.push(entry);
            }
            this.found.push(entry);
            return entry;
        }

        // The compiler's `splitRegex` captures the section name and the argument list, parentheses included.
        // `sectionLine` locates each group by its position in the header line.
        /** @param {number} number @param {RegExpExecArray} match */
        sectionLine(number, match) {
            const line = this.lines[number];
            const column = line.length - lstrip(line).length;
            const section = this.add(match[1], "section", number, column, this.mode, false);
            // The init section is the mode's top-level code, so its names take the mode scope
            this.section = match[1] === "init" ? null : match[1];
            this.sectionEntries = [section];
            if (match[2] !== undefined) {
                const start = line.indexOf(match[2], column + match[1].length);
                for (const [name, parameterColumn] of parameters(this.rules, line, start + 1, start + match[2].length - 1).found) {
                    this.add(name, "parameter", number, parameterColumn);
                }
            }
        }

        // Scan the statements of line[start:end]; return the number of following lines that a def header consumed
        /** @param {number} number @param {number} start @param {number} end @param {number} indent @return {number} */
        statements(number, start, end, indent) {
            let consumed = 0;
            for (const [begin, finish] of splitStatements(this.lines[number], start, end)) {
                consumed = Math.max(consumed, this.statement(number, begin, finish, indent));
            }
            return consumed;
        }

        /** @param {number} number @param {number} begin @param {number} end @param {number} indent @return {number} */
        statement(number, begin, end, indent) {
            const line = this.lines[number];
            const rule = this.rules;
            let match = matchAt(rule.definition, line, begin, end);
            if (match !== null) {
                return this.definition(number, match, end, indent);
            }
            match = matchAt(rule.declaration, line, begin, end);
            if (match !== null) {
                const entry = this.add(match[2], match[1] === "const" ? "constant" : "variable", number, span(match, 2)[0]);
                const brace = matchAt(rule.objectStart, line, span(match, 2)[1], end);
                if (brace !== null) {
                    entry.fields = objectFields(rule, this.lines, number, brace.index + brace[0].length - 1);
                }
                return 0;
            }
            if (matchAt(BLOCK_KEYWORD, line, begin, end) === null) {
                return 0;
            }
            this.blocks.push({indent, name: null, entries: []});
            this.headerNames(number, begin, end);
            const colon = headerColon(line, begin, end);
            return colon >= 0 ? this.statements(number, colon + 1, end, indent) : 0;
        }

        // Add the names that a with or for header binds
        /** @param {number} number @param {number} begin @param {number} end */
        headerNames(number, begin, end) {
            const line = this.lines[number];
            const rule = this.rules;
            let match = matchAt(rule.withNames, line, begin, end);
            if (match !== null) {
                this.addNames(number, span(match, 1));
                return;
            }
            match = matchAt(rule.forChain, line, begin, end);
            if (match !== null) {
                this.addNames(number, span(match, 1));
                this.add(match[2], "variable", number, span(match, 2)[0]);
                return;
            }
            match = matchAt(rule.forIn, line, begin, end);
            if (match !== null) {
                this.add(match[1], "variable", number, span(match, 1)[0]);
                if (match[2]) {
                    this.add(match[2], "variable", number, span(match, 2)[0]);
                }
            } else if (line.startsWith("for", begin)) {
                const counted = countVariable(rule, line, begin, end);
                if (counted !== null) {
                    this.add(counted[0], "variable", number, counted[1]);
                }
            }
        }

        /** @param {number} number @param {number[]} range */
        addNames(number, [start, end]) {
            const text = this.lines[number].slice(0, end);
            const regex = this.rules.identifier;
            regex.lastIndex = start;
            for (let match = regex.exec(text); match !== null; match = regex.exec(text)) {
                this.add(match[0], "variable", number, match.index);
            }
        }

        // Scan a with or for header whose name list continues on the next lines after commas.
        // Return the number of lines the header consumed after its first.
        /** @param {number} number @param {number} begin @param {number} indent @return {number} */
        joinedHeader(number, begin, indent) {
            const original = this.lines[number];
            let text = rstrip(original);
            this.pieces = [[0, number, 0]];
            let last = number;
            while (text.endsWith(",") && last + 1 < this.lines.length) {
                ++last;
                const piece = this.lines[last];
                this.pieces.push([text.length + 1, last, piece.length - lstrip(piece).length]);
                text += " " + rstrip(lstrip(piece));
            }
            this.lines[number] = text;
            this.statements(number, begin, text.length, indent);
            this.lines[number] = original;
            this.pieces = [];
            return last - number;
        }

        // Add a function and its parameters. A parameter list left open continues on the following lines that contain only parameters.
        /** @param {number} number @param {RegExpExecArray} match @param {number} end @param {number} indent @return {number} */
        definition(number, match, end, indent) {
            const func = this.add(match[1], "function", number, span(match, 1)[0], null, false);
            this.blocks.push({indent, name: match[1], entries: [func]});
            let last = number;
            let read = parameters(this.rules, this.lines[number], match.index + match[0].length, end);
            let close = read.close;
            for (const [name, column] of read.found) {
                this.add(name, "parameter", number, column);
            }
            while (close < 0 && last + 1 < this.lines.length) {
                const next = this.lines[last + 1];
                read = parameters(this.rules, next, 0, next.length);
                close = read.close;
                if (!read.onlyParameters || !(read.found.length > 0 || close >= 0)) {
                    close = -1;
                    break;
                }
                ++last;
                for (const [name, column] of read.found) {
                    this.add(name, "parameter", last, column);
                }
            }
            if (close >= 0) {
                const line = this.lines[last];
                const lineEnd = last === number ? end : line.length;
                const colon = headerColon(line, close + 1, lineEnd);
                if (colon >= 0) {
                    this.statements(last, colon + 1, lineEnd, indent);
                }
            }
            return last - number;
        }

        // Close the open blocks that a line at indent ends; last is the last nonblank line before that line
        /** @param {number} indent @param {number} last */
        closeBlocks(indent, last) {
            while (this.blocks.length > 0 && indent <= this.blocks[this.blocks.length - 1].indent) {
                setEnd(/** @type {Block} */ (this.blocks.pop()).entries, last);
            }
        }

        // Close every block and the open section at last; with whole, close the mode too
        /** @param {number} last @param {boolean} [whole] */
        closeSection(last, whole = false) {
            this.closeBlocks(-1, last);
            setEnd(this.sectionEntries || [], last);
            this.sectionEntries = null;
            if (whole && this.modeEntry) {
                setEnd([this.modeEntry], last);
            }
        }
    }

    // Scan the masked lines of a file from line first on
    /** @param {FileScan} state @param {string[]} lines @param {number} first */
    function scanLines(state, lines, first) {
        let number = first;
        let previous = first - 1;
        while (number < lines.length) {
            const line = lines[number];
            const body = lstrip(line);
            if (body === "") {
                ++number;
                continue;
            }
            const section = state.mode !== null && number + 1 < lines.length ? splitRegex.exec(line + "\n" + lines[number + 1] + "\n") : null;
            if (section !== null) {
                state.closeSection(previous);
                state.sectionLine(number, section);
                previous = number + 1;
                number += 2;
                continue;
            }
            let begin = line.length - body.length;
            // Tabs advance to the next multiple of 8 columns
            let indent = 0;
            for (const char of line.slice(0, begin)) {
                indent += char === "\t" ? 8 - (indent % 8) : 1;
            }
            if (body.startsWith("&")) {
                begin = line.length - lstrip(body.slice(1)).length;
            } else {
                state.closeBlocks(indent, previous);
            }
            const joined = matchAt(LIST_HEADER, line, begin) !== null && rstrip(line).endsWith(",");
            const consumed = joined ? state.joinedHeader(number, begin, indent) : state.statements(number, begin, line.length, indent);
            previous = number + consumed;
            number += 1 + consumed;
        }
        state.closeSection(previous, true);
    }

    // Return [kind, value, line, column] for each string and each of `{}[]:,` in JSON text that may contain comments
    /** @param {string} text @return {[boolean, string, number, number][]} */
    function jsonTokens(text) {
        /** @type {[boolean, string, number, number][]} */
        const tokens = [];
        let line = 0;
        let lineStart = 0;
        for (const match of text.matchAll(JSON_TOKEN)) {
            const groups = /** @type {Record<string, string | undefined>} */ (match.groups);
            const inBlock = groups.block === undefined ? [] : Array.from(groups.block.matchAll(/\r\n|\n|\r/g));
            const breaks = groups.break === undefined ? inBlock : [match];
            if (breaks.length > 0) {
                const last = breaks[breaks.length - 1];
                line += breaks.length;
                lineStart = match.index + (groups.break !== undefined ? 0 : last.index) + last[0].length;
            } else if (groups.string !== undefined) {
                tokens.push([true, groups.string, line, match.index - lineStart + 1]);
            } else if (groups.punctuation !== undefined) {
                tokens.push([false, match[0], line, match.index - lineStart]);
            }
        }
        return tokens;
    }

    // List the modes, assets, and constants of a game.json
    /** @param {string} url @param {string} text @return {any[]} */
    function scanGameJson(url, text) {
        const tokens = jsonTokens(text);
        const found = [];
        /** @type {[string, string | null][]} */
        const stack = [];
        /** @type {string | null} */
        let lastKey = null;
        for (let position = 0; position < tokens.length; ++position) {
            const [isString, value, line, column] = tokens[position];
            if (isString) {
                const following = tokens[position + 1];
                const top = stack.length === 2 ? stack[1] : ["", null];
                let kind;
                if (following && !following[0] && following[1] === ":") {
                    lastKey = value;
                    kind = top[0] === "{" ? GAME_JSON_KINDS.get(top[1] || "") : undefined;
                } else if (top[0] === "[" && top[1] === "modes") {
                    kind = "mode";
                }
                if (kind) {
                    // The mode name of a modes entry is its text after the last "/"
                    const name = kind === "mode" ? value.slice(value.lastIndexOf("/") + 1) : value;
                    found.push({name, kind, file: url, line, character: column + value.length - name.length, scope: "global"});
                }
            } else if (value === "{" || value === "[") {
                const before = tokens[position - 1];
                stack.push([value, before && !before[0] && before[1] === ":" ? lastKey : null]);
            } else if ((value === "}" || value === "]") && stack.length > 0) {
                stack.pop();
            }
        }
        return found;
    }

    // Return the [name, line, character] of the value of "start_mode", which names a mode of the game
    /** @param {string} text @return {[string, number, number][]} */
    function startModeSites(text) {
        const tokens = jsonTokens(text);
        /** @type {[string, number, number][]} */
        const found = [];
        for (let position = 0; position + 2 < tokens.length; ++position) {
            const [isKey, key] = tokens[position];
            const [isColon, colon] = tokens[position + 1];
            const [isValue, value, line, character] = tokens[position + 2];
            if (isKey && key === "start_mode" && !isColon && colon === ":" && isValue) {
                const name = value.slice(value.lastIndexOf("/") + 1);
                found.push([name, line, character + value.length - name.length]);
            }
        }
        return found;
    }

    // Return the RegExp of the compiler identifier pattern
    /** @return {RegExp} */
    const identifierRegex = () => new RegExp(identifierPattern);

    /** @param {string} url @param {string} text @param {RegExp} identifier @return {any[]} */
    function scan(url, text, identifier) {
        if (url.endsWith(".game.json")) {
            return scanGameJson(url, text);
        }
        const rule = rules(identifier.source);
        const lines = mask(text).split(LINE_BREAK);
        const header = lines.length > 1 && titleRegex.test(lines[0] + "\n" + lines[1] + "\n") ? rule.modeHeader.exec(lines[0]) : null;
        const state = new FileScan(rule, url, lines, header === null ? null : header[1]);
        if (header !== null) {
            state.modeEntry = state.add(header[1], "mode", 0, span(header, 1)[0], "global", false);
        }
        scanLines(state, lines, header === null ? 0 : 2);
        return state.found;
    }

    // Return [name, line, character] of every name in `text` that can refer to a declaration, declaration sites included. A name
    // after a member dot, the tail of a number, and an object-literal key are excluded.
    /** @param {string} text @param {RegExp} identifier @return {[string, number, number][]} */
    function uses(text, identifier) {
        const rule = rules(identifier.source);
        /** @type {[string, number, number][]} */
        const found = [];
        // Open brackets before the current position, innermost last
        /** @type {string[]} */
        const brackets = [];

        /** @param {string} fragment */
        function advance(fragment) {
            for (const c of fragment) {
                if ("([{".includes(c)) {
                    brackets.push(c);
                } else if (")]}".includes(c)) {
                    brackets.pop();
                }
            }
        }

        const lines = mask(text).split(LINE_BREAK);
        for (let number = 0; number < lines.length; ++number) {
            const line = lines[number];
            let position = 0;
            const regex = rule.identifier;
            regex.lastIndex = 0;
            for (let match = regex.exec(line); match !== null; match = regex.exec(line)) {
                const start = match.index;
                const end = regex.lastIndex;
                advance(line.slice(position, start));
                position = start;
                const digitBefore = start > 0 && line[start - 1] >= "0" && line[start - 1] <= "9";
                const key = brackets[brackets.length - 1] === "{" && matchAt(rule.field, line, start) !== null;
                if (!digitBefore && !key && Calls.memberDot(line, start) === null) {
                    found.push([match[0], number, start]);
                }
                regex.lastIndex = end;
            }
            advance(line.slice(position));
        }
        return found;
    }

    return {LINE_BREAK, identifierRegex, mask, inCommentOrString, scan, startModeSites, uses};
})();
