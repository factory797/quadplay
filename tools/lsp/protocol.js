// JSON-RPC 2.0 over LSP framing; a handler table maps method names to functions.

"use strict";

const Protocol = (function () {
    class RpcError extends Error {
        /** @param {number} code @param {string} message */
        constructor(code, message) {
            super(message);
            this.code = code;
        }
    }

    // Each %XX of encodeURIComponent stands for one UTF-8 byte, which gives Content-Length
    /** @param {any} value */
    function write(value) {
        const json = JSON.stringify(value);
        process.stdout.write(`Content-Length: ${encodeURIComponent(json).replace(/%../g, "x").length}\r\n\r\n${json}`);
    }

    // Return the response to a message, or null for a notification
    /** @param {any} handlers @param {any} message */
    function dispatch(handlers, message) {
        const {id, method, params = null} = message;
        let reply;
        try {
            if (!Object.hasOwn(handlers, method)) {
                throw new RpcError(-32601, `Method not found: ${method}`);
            }
            const result = handlers[method](params);
            reply = {result: result === undefined ? null : result};
        } catch (error) {
            if (!(error instanceof RpcError)) {
                throw error;
            }
            reply = {error: {code: error.code, message: error.message}};
            if (id === undefined && !method.startsWith("$/")) {
                process.stderr.write(`notification ${method}: ${error.message}\n`);
            }
        }
        return id === undefined ? null : {jsonrpc: "2.0", id, ...reply};
    }

    // Answer the frames of standard input. The buffer has one character per byte, because jsc has no TextDecoder; decodeURIComponent
    // reads %XX as UTF-8.
    /** @param {any} handlers */
    function serve(handlers) {
        let buffer = "";
        process.stdin.on("data", (bytes) => {
            buffer += Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
            for (let start = buffer.indexOf("\r\n\r\n") + 4; start > 3; start = buffer.indexOf("\r\n\r\n") + 4) {
                const end = start + parseInt(buffer.slice(0, start).split(/content-length: */i)[1]);
                if (buffer.length < end) {
                    return;
                }
                const body = buffer.slice(start, end).replace(/[^]/g, (byte) => "%" + byte.charCodeAt(0).toString(16).padStart(2, "0"));
                buffer = buffer.slice(end);
                const response = dispatch(handlers, JSON.parse(decodeURIComponent(body)));
                if (response !== null) {
                    write(response);
                }
            }
        });
    }

    return {
        INVALID_REQUEST: -32600, INVALID_PARAMS: -32602, REQUEST_FAILED: -32803, RpcError, serve,
        /** @param {string} method @param {any} params */
        notify: (method, params) => write({jsonrpc: "2.0", method, params}),
    };
})();
