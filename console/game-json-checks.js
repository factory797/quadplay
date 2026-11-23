/// <reference path="pyxlscript-compiler.js" />
/// <reference path="quadplay-load.js" />
// The rules of a game.json, shared by the IDE loader in console/quadplay-load.js and by the Pyxlscript language server in
// tools/lsp/game_files.js, so that a game the server calls clean loads in the IDE. Each caller passes `fail`, which raises an
// error the way its host reports one. Defines the global `GameJSONChecks`.

"use strict";

const GameJSONChecks = (function () {
    // Apply the defaults and check the structure that every host needs. A missing asset table becomes an empty object, a missing
    // script list an empty list, and a missing screen size the default size.
    /** @param {string} gameURL @param {any} gameJSON @param {(message: string) => never} fail */
    function gameShape(gameURL, gameJSON, fail) {
        if (!Array.isArray(gameJSON.modes)) {
            fail("The modes parameter is not an array");
        }
        // Only a missing table gets the default; null, a string, and a number are reported
        if (gameJSON.assets === undefined) {
            gameJSON.assets = {};
        }
        if (gameJSON.assets === null || typeof gameJSON.assets !== "object") {
            fail("The assets parameter is not an object in " + gameURL);
        }
        for (const assetName in gameJSON.assets) {
            if (assetName[0] === "$") {
                fail('Illegal asset name: "' + assetName + '"');
            }
        }
        if (!gameJSON.scripts) {
            gameJSON.scripts = [];
        }
        if (!Array.isArray(gameJSON.scripts)) {
            fail("The scripts parameter is not an array in " + gameURL);
        }
        gameJSON.screen_size = gameJSON.screen_size || {x: 384, y: 224};
        const {x, y} = gameJSON.screen_size;
        if (!allowedScreenSizes.some((size) => size.x === x && size.y === y)) {
            fail(`${x} x ${y} is not a supported screen size.`);
        }
    }

    // Return the value of each mode, in order, as the name that the compiler declares: the text after the last "/", with a
    // leading underscore replaced by "$". Check that each name is a PyxlScript identifier and that start_mode names one.
    /** @param {string} gameURL @param {string[]} modePaths @param {string} startMode @param {(key: string) => number} lineOf
     *  @param {(message: string) => never} fail @return {string[]} */
    function modeList(gameURL, modePaths, startMode, lineOf, fail) {
        const names = modePaths.map((path) => path.replace(/^.*\//, "").replace(/^_(?=.)/, "$$"));
        names.forEach((name, index) => {
            const declared = name.replace(/^\$/, "_");
            const length = (declared.match(new RegExp("^" + identifierPattern)) || [""])[0].length;
            if (length < declared.length) {
                fail(`${gameURL} line ${lineOf('"' + modePaths[index] + '"')}: mode name "${declared}" contains illegal character "${declared[length]}". Mode names must be PyxlScript identifiers.`);
            }
        });
        if (startMode === undefined) {
            fail(`${gameURL} missing required "start_mode" key. Recommendation: add \`"start_mode": "${modePaths[0]}"\` at line ${lineOf('"modes"')}`);
        }
        if (!names.includes(startMode)) {
            fail(`${gameURL} line ${lineOf('"start_mode"')}: "start_mode" value "${startMode}" does not name a mode in "modes".`);
        }
        return names;
    }

    return {gameShape, modeList};
})();
