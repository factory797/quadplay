// Browser globals that the compiler scripts read, for a global that lacks them. Load it before console/WorkJSON.js,
// console/vendor/vectorify.js, console/quadplay-load.js and console/pyxlscript-compiler.js, in that order.
//
// Define only the names the global lacks: a jsc global has none of them, and an Edge page or worker has its own read-only
// navigator. On jsc, the Safari user agent makes the compiler write $currentLineNumber statements into the program, which
// jsToPSError uses to find the line of a runtime error on that engine.
// The top-level declaration of `location` shadows the engine's `location`, which on Edge names the host page. GameFiles.setQuadplayRoot
// sets its href, which quadplay-load.js reads to resolve quad:// URLs.

"use strict";

// TypeScript accepts a redeclaration of the DOM's `location` only as a var of the same type
// eslint-disable-next-line no-var
/** @type {Location} */ var location = /** @type {any} */ ({href: ""});

(function () {
    const global = /** @type {any} */ (globalThis);
    /** @type {Record<string, unknown>} */
    const defaults = {
        window: globalThis,
        navigator: {userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"},
        useIDE: false,
    };
    for (const [name, value] of Object.entries(defaults)) {
        if (!(name in global)) {
            global[name] = value;
        }
    }
})();
