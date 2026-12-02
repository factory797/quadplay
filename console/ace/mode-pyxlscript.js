define("ace/mode/pyxlscript_highlight_rules",["require","exports","module","ace/lib/oop","ace/mode/text_highlight_rules"], function(require, exports) {
    "use strict";

    const oop = require("../lib/oop");
    const TextHighlightRules = require("./text_highlight_rules").TextHighlightRules;

    const PyxlScriptHighlightRules = function() {

        // BEGIN KEYWORDS GENERATED CODE
        const keywords = "NaN|and|args|arguments|as|async|at|auto|await|because|begin|bitand|bitashl|bitnot|bitor|bitshl|bitshr|bitxor|break|catch|class|const|constructor|cont|continue|coroutine|def|default|deg|delete|do|elif|else|end|enum|extern|final|finally|for|freeze|from|function|get|global|go|goto|has|if|implements|import|in|include|inherits|interface|launch_game|let|local|main|mod|mode|module|new|nonlocal|not|null|or|otherwise|package|preserve|preserving_transform|private|protected|prototype|public|require|requires|ret|return|seal|set|show|static|strict|template|then|throw|to|to_string|try|unless|until|use|using|var|when|while|with|xor|yield";
        // END KEYWORDS

        // BEGIN CONSTANTS GENERATED CODE
        const builtinConstants = "ASSETS|CONSTANTS|CREDITS|HOST_CODE|IDE_USER|QUADPLAY_INFO|SCREEN_SIZE|SOURCE_LOCATION|VIEW_ARRAY|epsilon|false|game_frames|gamepad_array|infinity|joy|mode_frames|nan|nil|pi|touch|true|°|¼|½|¾|ε|ξ|π|⅐|⅑|⅒|⅓|⅔|⅕|⅖|⅗|⅘|⅙|⅛|∅|∞";
        // END CONSTANTS

        // BEGIN FUNCTIONS GENERATED CODE
        const builtinFunctions = "ABS|ADD|CEIL|CLAMP|DIV|FLOOR|LERP|MAD|MAT2x2_MATMUL_XY|MAT2x2_MATMUL_XZ|MAT3x3_MATMUL_XYZ|MAT3x3_ORTHONORMALIZE|MAT3x4_MATMUL_XYZ|MAT3x4_MATMUL_XYZW|MAX|MEAN|MEAN3|MEAN4|MIN|MUL|PROD|RGBA_ADD_RGBA|RGBA_DIV|RGBA_DIV_RGBA|RGBA_DOT_RGBA|RGBA_LERP|RGBA_MUL|RGBA_MUL_RGBA|RGBA_SUB_RGBA|RGB_ADD|RGB_ADD_RGB|RGB_DISTANCE|RGB_DIV|RGB_DIV_RGB|RGB_DOT_RGB|RGB_LERP|RGB_MUL|RGB_MUL_RGB|RGB_SUB_RGB|ROUND|SIGN|SUB|SUM|XYZ_ADD_XYZ|XYZ_CRS_XYZ|XYZ_DIRECTION|XYZ_DISTANCE|XYZ_DIV|XYZ_DIV_XYZ|XYZ_DOT_XYZ|XYZ_LERP|XYZ_MAD_S_XYZ|XYZ_MAGNITUDE|XYZ_MUL|XYZ_MUL_XYZ|XYZ_SUB_XYZ|XY_ADD_XY|XY_CRS_XY|XY_DIRECTION|XY_DISTANCE|XY_DIV|XY_DIV_XY|XY_DOT_XY|XY_LERP|XY_MAD_S_XY|XY_MAD_XY_XY|XY_MAGNITUDE|XY_MUL|XY_MUL_XY|XY_SUB_XY|XZ_ADD_XZ|XZ_DIRECTION|XZ_DISTANCE|XZ_DIV|XZ_DIV_XZ|XZ_DOT_XZ|XZ_LERP|XZ_MAGNITUDE|XZ_MUL|XZ_MUL_XZ|XZ_SUB_XZ|abs|acos|add_frame_hook|add_http_frame_hook|angle_to_xy|animation_frame|any_button_press|any_button_release|array_value|artist_hsv_to_rgb|asin|assert|atan|axis_aligned_draw_box|call|capitalized|cbrt|ceil|clamp|clone|compose_transform|conduit_close|conduit_iterate|conduit_listen|conduit_send|contains|convex_hull|copy|cos|cross|debug_pause|debug_print|debug_watch|decode_conduit_diagnostic_code|deep_clone|delay|device_control|direction|disconnect_guest|dot|draw_bounds|draw_corner_rect|draw_disk|draw_entity|draw_line|draw_map|draw_map_span|draw_physics|draw_point|draw_poly|draw_previous_mode|draw_rect|draw_sprite|draw_sprite_corner_rect|draw_text|draw_tri|ends_with|entity_add_child|entity_apply_fluid_force|entity_apply_force|entity_apply_impulse|entity_area|entity_inertia|entity_mass|entity_move|entity_point_vel|entity_projected_length|entity_remove_all|entity_remove_child|entity_simulate|entity_update_children|equivalent|evaluate_constant_expression|exp|extend|extended|fast_remove_key|fast_remove_value|find|find_max_value|find_min_value|find_move|find_path|floor|format_number|get_audio_status|get_background|get_camera|get_clip|get_conduit_diagnostic_code|get_conduit_online_status|get_map_pixel_color|get_map_pixel_color_by_ws_coord|get_map_sprite|get_map_sprite_by_ws_coord|get_mode|get_node_netid|get_post_effects|get_previous_mode|get_transform|gray|hash|hsv|hsva|http_iterate|http_poll|insert|intersect_clip|is_array|is_boolean|is_function|is_nan|is_nil|is_number|is_object|is_string|iterate|iterate_pairs|iterated|join|keys|last_key|last_value|lerp|lerp_angle|linstep|load_local|local_time|log|log10|log2|loop|lowercase|magnitude|magnitude_squared|make_array|make_bot_gamepad|make_conduit|make_contact_group|make_entity|make_http|make_move_finder|make_physics|make_random|make_spline|map_find_path|map_generate_maze|map_resize|max|max_value|mid|midi_send_raw|min|min_value|noise|now|oscillate|overlaps|parse|pass_through|pause_menu|penultimate_value|perceptual_lerp_color|perp|physics_add_contact_callback|physics_add_entity|physics_attach|physics_detach|physics_entity_contacts|physics_entity_has_contacts|physics_remove_all|physics_remove_entity|physics_simulate|play_sound|pop|pop_front|pop_mode|pow|push|push_front|push_mode|quit_game|random|random_direction2D|random_direction3D|random_from_distribution|random_gaussian|random_gaussian2D|random_gaussian3D|random_integer|random_key|random_on_circle|random_on_cube|random_on_sphere|random_on_square|random_sign|random_truncated_gaussian|random_truncated_gaussian2D|random_truncated_gaussian3D|random_value|random_within_circle|random_within_cube|random_within_region|random_within_sphere|random_within_square|random_within_tri|ray_intersect|ray_intersect_map|remove_all|remove_frame_hook|remove_frame_hooks_by_mode|remove_key|remove_values|replace|reset_camera|reset_clip|reset_conduits|reset_game|reset_post_effects|reset_transform|resize|resized|resume_audio|reverse|reversed|rgb|rgb_to_xyz|rgba|rotation_sign|round|save_local|sequence|set_background|set_camera|set_clip|set_map_sprite|set_map_sprite_by_ws_coord|set_mode|set_node_netid|set_pan|set_pause_menu|set_pitch|set_playback_rate|set_post_effects|set_random_seed|set_screen_size|set_transform|set_volume|shuffle|shuffled|sign|sign_nonzero|sin|size|slice|smootherstep|smoothstep|sort|sorted|splice|spliced|split|sprite_pixel_color|sprite_transfer_orientation|sqrt|start_hosting|starts_with|stop_audio|stop_hosting|string_compress|string_decompress|swap|tan|text_width|titlecase|todo|transform_cs_to_ss|transform_cs_to_ws|transform_cs_z_to_ss_z|transform_cs_z_to_ws_z|transform_es_to_es|transform_es_to_sprite_space|transform_es_to_ws|transform_from|transform_map_layer_to_ws_z|transform_map_space_to_ws|transform_sprite_space_to_es|transform_ss_to_cs|transform_ss_to_ws|transform_ss_z_to_cs_z|transform_to|transform_to_child|transform_to_parent|transform_ws_to_cs|transform_ws_to_es|transform_ws_to_map_space|transform_ws_to_ss|transform_ws_z_to_cs_z|transform_ws_z_to_map_layer|transform_ws_z_to_ss_z|trim_spaces|trunc|type|unparse|unparse_hex_color|up_y|update_bot_gamepad|uppercase|utc_now|utc_time|values|xy|xy_to_angle|xy_to_xz|xyz|xyz_to_rgb|xz|xz_to_xy|xz_to_xyz";
        // END FUNCTIONS
        
        const keywordMapper = this.createKeywordMapper({
            "support.function": builtinFunctions,
            "constant.language": builtinConstants,
            "keyword": keywords
        }, "identifier");

        const strPre = "[uU]?";
        const strRawPre = "[rR]";
        const strFormatPre = "[fF]";
        const strRawFormatPre = "(?:[rR][fF]|[fF][rR])";
        const decimalInteger = "(?:(?:[1-9]\\d*)|(?:0))";
        const octInteger = "(?:0[oO]?[0-7]+)";
        const hexInteger = "(?:0[xX][\\dA-Fa-f]+)";
        const binInteger = "(?:0[bB][01]+)";
        const integer = "(?:" + decimalInteger + "|" + octInteger + "|" + hexInteger + "|" + binInteger + ")";

        const exponent = "(?:[eE][+-]?\\d+)";
        const fraction = "(?:\\.\\d+)";
        const intPart = "(?:\\d+)";
        const pointFloat = "(?:(?:" + intPart + "?" + fraction + ")|(?:" + intPart + "\\.))";
        const exponentFloat = "(?:(?:" + pointFloat + "|" + intPart + ")" + exponent + ")";
        const floatNumber = "(?:" + exponentFloat + "|" + pointFloat + ")";

        const stringEscape = "\\\\(x[0-9A-Fa-f]{2}|[0-7]{3}|[\\\\abfnrtv'\"]|U[0-9A-Fa-f]{8}|u[0-9A-Fa-f]{4})";

        const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent) || isUIWebView;

        this.$rules = {
            "start" : [
                {
                    token : "section",
                    regex : "^[A-Z_][A-Za-z_]+|^frame|^[-─—━⎯=═⚌]{5,}$"
                },
                {
                    token : "section",
                    regex : "^(enter|leave)(?=[^\\n]*$)"
                },
                (isSafari ? {} : // Safari doesn't support lookbehind
                 {
                     token : "functiondecl",
                     regex : "(?<=^[ ]*def[ ]+)([A-Za-z_]+)"
                 }),
                {
                    token : "comment",
                    regex : "//.*$"
                },
                {
                    token : "comment", // multi line comment
                    regex : "\\/\\*",
                    next : "multilinecomment"
                },
                {
                    token : "string",           // multi line """ string start
                    regex : strPre + '"{3}',
                    next : "qqstring3"
                }, {
                    token : "string",           // " string
                    regex : strPre + '"(?=.)',
                    next : "qqstring"
                }, {
                    token : "string",           // multi line ''' string start
                    regex : strPre + "'{3}",
                    next : "qstring3"
                }, {
                    token : "string",           // ' string
                    regex : strPre + "'(?=.)",
                    next : "qstring"
                }, {
                    token: "string",
                    regex: strRawPre + '"{3}',
                    next: "rawqqstring3"
                }, {
                    token: "string", 
                    regex: strRawPre + '"(?=.)',
                    next: "rawqqstring"
                }, {
                    token: "string",
                    regex: strRawPre + "'{3}",
                    next: "rawqstring3"
                }, {
                    token: "string",
                    regex: strRawPre + "'(?=.)",
                    next: "rawqstring"
                }, {
                    token: "string",
                    regex: strFormatPre + '"{3}',
                    next: "fqqstring3"
                }, {
                    token: "string",
                    regex: strFormatPre + '"(?=.)',
                    next: "fqqstring"
                }, {
                    token: "string",
                    regex: strFormatPre + "'{3}",
                    next: "fqstring3"
                }, {
                    token: "string",
                    regex: strFormatPre + "'(?=.)",
                    next: "fqstring"
                },{
                    token: "string",
                    regex: strRawFormatPre + '"{3}',
                    next: "rfqqstring3"
                }, {
                    token: "string",
                    regex: strRawFormatPre + '"(?=.)',
                    next: "rfqqstring"
                }, {
                    token: "string",
                    regex: strRawFormatPre + "'{3}",
                    next: "rfqstring3"
                }, {
                    token: "string",
                    regex: strRawFormatPre + "'(?=.)",
                    next: "rfqstring"
                }, {
                    token: "keyword.operator",
                    regex: "\\+|\\-|\\*|\\/|\\/\\/|<<|>>|\\||\\^|~|<|>|<=|=>|==|!=|=|¬|∩|∪|‖|⌊|⌋|⌈|⌉|…|∈|∊|≟|▶|◀|▶=|◀=|≠|≤|≥|\\.\\.\\."
                }, {
                    token: "punctuation",
                    regex: ",|:|;|\\->|\\+=|\\-=|\\*=|\\/=|\\/\\/=|>>=|<<="

                }, {
                    token: "paren.lparen",
                    regex: "[\\[\\(\\{]"
                }, {
                    token: "paren.rparen",
                    regex: "[\\]\\)\\}]"
                }, {
                    token: "text",
                    regex: "\\s+"
                }, {
                    include: "constants"
                }],
            "multilinecomment": [
                {
                    token: "comment",
                    regex: '\\*\\/',
                    next: "start"
                },
                {
                    defaultToken: "comment"
                }
            ],
            
            "qqstring3": [{
                token: "constant.language.escape",
                regex: stringEscape
            }, {
                token: "string", // multi line """ string end
                regex: '"{3}',
                next: "start"
            }, {
                defaultToken: "string"
            }],
            "qstring3": [{
                token: "constant.language.escape",
                regex: stringEscape
            }, {
                token: "string",  // multi line ''' string end
                regex: "'{3}",
                next: "start"
            }, {
                defaultToken: "string"
            }],
            "qqstring": [{
                token: "constant.language.escape",
                regex: stringEscape
            }, {
                token: "string",
                regex: "\\\\$",
                next: "qqstring"
            }, {
                token: "string",
                regex: '"|$',
                next: "start"
            }, {
                defaultToken: "string"
            }],
            "qstring": [{
                token: "constant.language.escape",
                regex: stringEscape
            }, {
                token: "string",
                regex: "\\\\$",
                next: "qstring"
            }, {
                token: "string",
                regex: "'|$",
                next: "start"
            }, {
                defaultToken: "string"
            }],
            "rawqqstring3": [{
                token: "string", // multi line """ string end
                regex: '"{3}',
                next: "start"
            }, {
                defaultToken: "string"
            }],
            "rawqstring3": [{
                token: "string",  // multi line ''' string end
                regex: "'{3}",
                next: "start"
            }, {
                defaultToken: "string"
            }],
            "rawqqstring": [{
                token: "string",
                regex: "\\\\$",
                next: "rawqqstring"
            }, {
                token: "string",
                regex: '"|$',
                next: "start"
            }, {
                defaultToken: "string"
            }],
            "rawqstring": [{
                token: "string",
                regex: "\\\\$",
                next: "rawqstring"
            }, {
                token: "string",
                regex: "'|$",
                next: "start"
            }, {
                defaultToken: "string"
            }],
            "fqqstring3": [{
                token: "constant.language.escape",
                regex: stringEscape
            }, {
                token: "string", // multi line """ string end
                regex: '"{3}',
                next: "start"
            }, {
                token: "paren.lparen",
                regex: "{",
                push: "fqstringParRules"
            }, {
                defaultToken: "string"
            }],
            "fqstring3": [{
                token: "constant.language.escape",
                regex: stringEscape
            }, {
                token: "string",  // multi line ''' string end
                regex: "'{3}",
                next: "start"
            }, {
                token: "paren.lparen",
                regex: "{",
                push: "fqstringParRules"
            }, {
                defaultToken: "string"
            }],
            "fqqstring": [{
                token: "constant.language.escape",
                regex: stringEscape
            }, {
                token: "string",
                regex: "\\\\$",
                next: "fqqstring"
            }, {
                token: "string",
                regex: '"|$',
                next: "start"
            }, {
                token: "paren.lparen",
                regex: "{",
                push: "fqstringParRules"
            }, {
                defaultToken: "string"
            }],
            "fqstring": [{
                token: "constant.language.escape",
                regex: stringEscape
            }, {
                token: "string",
                regex: "'|$",
                next: "start"
            }, {
                token: "paren.lparen",
                regex: "{",
                push: "fqstringParRules"
            }, {
                defaultToken: "string"
            }],
            "rfqqstring3": [{
                token: "string", // multi line """ string end
                regex: '"{3}',
                next: "start"
            }, {
                token: "paren.lparen",
                regex: "{",
                push: "fqstringParRules"
            }, {
                defaultToken: "string"
            }],
            "rfqstring3": [{
                token: "string",  // multi line ''' string end
                regex: "'{3}",
                next: "start"
            }, {
                token: "paren.lparen",
                regex: "{",
                push: "fqstringParRules"
            }, {
                defaultToken: "string"
            }],
            "rfqqstring": [{
                token: "string",
                regex: "\\\\$",
                next: "rfqqstring"
            }, {
                token: "string",
                regex: '"|$',
                next: "start"
            }, {
                token: "paren.lparen",
                regex: "{",
                push: "fqstringParRules"
            }, {
                defaultToken: "string"
            }],
            "rfqstring": [{
                token: "string",
                regex: "'|$",
                next: "start"
            }, {
                token: "paren.lparen",
                regex: "{",
                push: "fqstringParRules"
            }, {
                defaultToken: "string"
            }],
            "fqstringParRules": [{//TODO: nested {}
                token: "paren.lparen",
                regex: "[\\[\\(]"
            }, {
                token: "paren.rparen",
                regex: "[\\]\\)]"
            }, {
                token: "string",
                regex: "\\s+"
            }, {
                token: "string",
                regex: "'[^']*'"
            }, {
                token: "string",
                regex: '"[^"]*"'
            }, {
                token: "function.support",
                regex: "(!s|!r|!a)"
            }, {
                include: "constants"
            },{
                token: 'paren.rparen',
                regex: "}",
                next: 'pop'
            },{
                token: 'paren.lparen',
                regex: "{",
                push: "fqstringParRules"
            }],

            "constants": [
                {
                    token: "constant.numeric",
                    regex: "[%°∞½⅓⅔¼¾⅕⅖⅗⅘⅙⅐⅛⅑⅒°επ∅∞⁰¹²³⁴⁵⁶⁷⁸⁹]"},
                {
                    token: "constant.numeric", // imaginary
                    regex: "(?:" + floatNumber + "|\\d+)[jJ]\\b"
                }, {
                    token: "constant.numeric", // float
                    regex: floatNumber
                }, {
                    token: "constant.numeric", // long integer
                    regex: integer + "[lL]\\b"
                }, {
                    token: "constant.numeric", // integer
                    regex: integer + "\\b"
                }, {
                    token: ["punctuation", "variable"],// method
                    regex: "(\\.)([a-zA-Z_]+)\\b"
                }, {
                    token: "support.function",
                    regex: "\\b(?:random|size|loop)(?=\\()"
                }, {
                    token: keywordMapper,
                    regex: "[a-zA-Z_$][a-zA-Z0-9_$]*\\b"
                }]
        };
        this.normalizeRules();
    };

    oop.inherits(PyxlScriptHighlightRules, TextHighlightRules);

    exports.PyxlScriptHighlightRules = PyxlScriptHighlightRules;
});

define("ace/mode/folding/pyxlscriptic",["require","exports","module","ace/lib/oop","ace/mode/folding/fold_mode"], function(require, exports) {
    "use strict";

    const oop = require("../../lib/oop");
    const BaseFoldMode = require("./fold_mode").FoldMode;

    const FoldMode = exports.FoldMode = function(markers) {
        this.foldingStartMarker = new RegExp("([\\[{])(?:\\s*)$|(" + markers + ")(?:\\s*)(?:#.*)?$");
    };
    oop.inherits(FoldMode, BaseFoldMode);

    (function() {

        this.getFoldWidgetRange = function(session, foldStyle, row) {
            void foldStyle;
            const line = session.getLine(row);
            const match = line.match(this.foldingStartMarker);
            if (match) {
                if (match[1]) {
                    return this.openingBracketBlock(session, match[1], row, match.index);
                }
                if (match[2]) {
                    return this.indentationBlock(session, row, match.index + match[2].length);
                }
                return this.indentationBlock(session, row);
            }
            return null;
        };

    }).call(FoldMode.prototype);

});

define("ace/mode/pyxlscript",["require","exports","module","ace/lib/oop","ace/mode/text","ace/mode/pyxlscript_highlight_rules","ace/mode/folding/pyxlscriptic","ace/range"], function(require, exports) {
    "use strict";

    const oop = require("../lib/oop");
    const TextMode = require("./text").Mode;
    const PyxlScriptHighlightRules = require("./pyxlscript_highlight_rules").PyxlScriptHighlightRules;
    const PyxlScriptFoldMode = require("./folding/pyxlscriptic").FoldMode;
    const Range = require("../range").Range;

    const Mode = function() {
        this.HighlightRules = PyxlScriptHighlightRules;
        this.foldingRules = new PyxlScriptFoldMode("\\:");
        this.$behaviour = this.$defaultBehaviour;
    };
    oop.inherits(Mode, TextMode);

    (function() {

        this.lineCommentStart = "//";

        this.getNextLineIndent = function(state, line, tab) {
            let indent = this.$getIndent(line);

            const tokenizedLine = this.getTokenizer().getLineTokens(line, state);
            const tokens = tokenizedLine.tokens;

            if (tokens.length && tokens[tokens.length-1].type === "comment") {
                return indent;
            }

            if (state === "start") {
                const match = line.match(/^.*[\{\(\[:]\s*$/);
                if (match) {
                    indent += tab;
                }
            }

            return indent;
        };

        const outdents = {
            "return": 1,
            "break": 1,
            "continue": 1
        };
        
        this.checkOutdent = function(state, line, input) {
            if (input !== "\r\n" && input !== "\r" && input !== "\n") {
                return false;
            }

            const tokens = this.getTokenizer().getLineTokens(line.trim(), state).tokens;
            
            if (!tokens) {
                return false;
            }
            let last;
            do {
                last = tokens.pop();
            } while (last && (last.type === "comment" || (last.type === "text" && last.value.match(/^\s+$/))));
            
            if (!last) {
                return false;
            }
            
            return (last.type === "keyword" && outdents[last.value]);
        };

        this.autoOutdent = function(state, doc, row) {
            void state;
            
            row += 1;
            const indent = this.$getIndent(doc.getLine(row));
            const tab = doc.getTabString();
            if (indent.slice(-tab.length) === tab) {
                doc.remove(new Range(row, indent.length-tab.length, row, indent.length));
            }
        };

        this.$id = "ace/mode/pyxlscript";
    }).call(Mode.prototype);

    exports.Mode = Mode;
});

(function() {
    window.require(["ace/mode/pyxlscript"], function(m) {
        if (typeof module === "object" && typeof exports === "object" && module) {
            module.exports = m;
        }
    });
})();

