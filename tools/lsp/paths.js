// Path and file URI helpers that follow posixpath, pathlib as_uri and url2pathname, except that normalizePath collapses "//".

"use strict";

const Paths = (function () {
    /** @param {string} path */
    function normalizePath(path) {
        const root = path.startsWith("/") ? "/" : "";
        /** @type {string[]} */
        const parts = [];
        for (const part of path.replace(/\\/g, "/").split("/")) {
            if (part === ".." && parts.length > 0 && parts[parts.length - 1] !== "..") {
                parts.pop();
            } else if (part !== "" && part !== "." && (part !== ".." || root === "")) {
                parts.push(part);
            }
        }
        return root + parts.join("/") || ".";
    }

    /** @param {string} path */
    function directoryOf(path) {
        const slash = path.lastIndexOf("/");
        return slash < 0 ? "" : path.slice(0, slash) || "/";
    }

    /** @param {string} directory @param {string} name */
    function joinPath(directory, name) {
        return name.startsWith("/") ? name : directory + (directory === "" || directory.endsWith("/") ? "" : "/") + name;
    }

    /** @param {string} path */
    function fileUri(path) {
        const slashed = path.replace(/\\/g, "/");
        const drive = /^[A-Za-z]:(?=\/|$)/.exec(slashed);
        // pathlib also escapes !'()*
        const encoded = encodeURIComponent(drive === null ? slashed : slashed.slice(2)).replace(/%2F/g, "/")
            .replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
        return "file://" + (drive === null ? "" : "/" + drive[0]) + encoded;
    }

    /** @param {string} uri */
    function pathOf(uri) {
        if (!uri.startsWith("file:")) { return uri; }
        const path = decodeURIComponent(uri.slice(5).replace(/^\/\/[^/]*/, "").replace(/[?#].*$/s, ""));
        return /^\/[A-Za-z]:/.test(path) ? path.slice(1) : path;
    }

    return {normalizePath, directoryOf, joinPath, fileUri, pathOf};
})();
