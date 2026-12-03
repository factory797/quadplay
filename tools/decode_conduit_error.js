// Entry script of `tools/decode_conduit_error`, which passes it to centroid after console/quadplay-conduit.js and console/quadplay-conduit-diagnostic.js. Prints the values
// that decode_conduit_diagnostic_code() unpacks from the code on the command line, one `name: value` line for each.
// quadplay-conduit-diagnostic.js is the single definition of the code layout.

"use strict";

(function () {
    // A code is groups of symbols separated by spaces, so the shell may deliver it as several arguments
    const code = process.argv.slice(2).join(" ");
    if (code === "") {
        process.stderr.write("usage: decode_conduit_error CODE\n" +
                             "CODE is a string from get_conduit_diagnostic_code(), such as \"RJMQq vq85M 2bcqt PM3FH rww7X\".\n");
        process.exit(2);
    }

    const field = conduitNetwork.decode_conduit_diagnostic_code(code);
    if (field === undefined) {
        process.stderr.write("decode_conduit_error: \"" + code + "\" is not a conduit diagnostic code. It was mistyped, or it has " +
                             "a layout that this version of quadplay-conduit-diagnostic.js does not decode.\n");
        process.exit(1);
    }

    const width = Math.max(...Object.keys(field).map(function (name) { return name.length; }));
    for (const name of Object.keys(field)) {
        process.stdout.write((name + ":").padEnd(width + 2) + field[name] + "\n");
    }
})();
