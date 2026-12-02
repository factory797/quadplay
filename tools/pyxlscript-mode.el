;; pyxlscript-mode.el --- Major mode for editing Quadplay PyxLScript. -*- coding: utf-8 -*-

;; Copyright © 2025, by Morgan McGuire

;; Author: Morgan McGuire, https://casual-effects.com
;; URL: https://github.com/factory797/quadplay/blob/main/tools/pyxlscript-mode.el
;; Version: 0.0.3
;; Keywords: languages, pyxlscript

;; To use this mode, put the file in your elisp directory. Mine is "~/.emacs.d/lisp"
;; and then add to your .emacs:
;;
;;   (autoload 'pyxlscript-mode "pyxlscript-mode")
;;   (add-to-list 'auto-mode-alist '("\\.pyx\\'" . pyxlscript-mode))


;; See http://ergoemacs.org/emacs/elisp_write_major_mode_index.html
(defvar pyxlscript-mode-syntax-table nil "Syntax table for `pyxlscript-mode'.")

(setq pyxlscript-mode-syntax-table
      (let ( (synTable (make-syntax-table)))
        ;; C and C++ style comments "// …", "/* … */" (based on https://github.com/emacs-mirror/emacs/blob/master/lisp/progmodes/cc-langs.el)
        (modify-syntax-entry ?/  ". 124b" synTable)
        (modify-syntax-entry ?*  ". 23"   synTable)
        (modify-syntax-entry ?\n "> b"  synTable)
        synTable))

(define-derived-mode pyxlscript-mode python-mode "pyxlscript"
  "Major mode to edit Pyxlscript files." :syntax-table pyxlscript-mode-syntax-table

  ;; 4-space indenting
  (setq-local tab-width 4)

  (setq indent-tabs-mode nil)
  (setq python-indent 4)
  (setq python-indent-offset 4)
  (setq python-guess-indent nil)

  ;; For hotkeys
  (setq-local comment-start "/*")
  (setq-local comment-start-skip "/\\*+[ \t]*")
  (setq-local comment-end "*/")
  (setq-local comment-end-skip "[ \t]*\\*+/")


  ;; Syntax highlighting
  (let ((keyword-exp (regexp-opt '(
; BEGIN KEYWORDS GENERATED CODE
"NaN" "and" "args" "arguments" "as" "async" "at" "auto" "await" "because" "begin" "bitand" "bitashl" "bitnot" "bitor" "bitshl" "bitshr" "bitxor" "break" "catch" "class" "const" "constructor" "cont" "continue" "coroutine" "def" "default" "deg" "delete" "do" "elif" "else" "end" "enum" "extern" "final" "finally" "for" "freeze" "from" "function" "get" "global" "go" "goto" "has" "if" "implements" "import" "in" "include" "inherits" "interface" "launch_game" "let" "local" "main" "mod" "mode" "module" "new" "nonlocal" "not" "null" "or" "otherwise" "package" "preserve" "preserving_transform" "private" "protected" "prototype" "public" "require" "requires" "ret" "return" "seal" "set" "show" "static" "strict" "template" "then" "throw" "to" "to_string" "try" "unless" "until" "use" "using" "var" "when" "while" "with" "xor" "yield"
; END KEYWORDS
) 'symbols))
        (literal-exp (regexp-opt '(
; BEGIN CONSTANTS GENERATED CODE
"ASSETS" "CONSTANTS" "CREDITS" "HOST_CODE" "IDE_USER" "QUADPLAY_INFO" "SCREEN_SIZE" "SOURCE_LOCATION" "VIEW_ARRAY" "epsilon" "false" "game_frames" "gamepad_array" "infinity" "joy" "mode_frames" "nan" "nil" "pi" "touch" "true" "°" "¼" "½" "¾" "ε" "ξ" "π" "⅐" "⅑" "⅒" "⅓" "⅔" "⅕" "⅖" "⅗" "⅘" "⅙" "⅛" "∅" "∞"
; END CONSTANTS
) 'symbols))
        (event-exp   (regexp-opt '("enter" "leave" "frame") 'symbols))
        (builtin-exp (regexp-opt '(
; BEGIN FUNCTIONS GENERATED CODE
"ABS" "ADD" "CEIL" "CLAMP" "DIV" "FLOOR" "LERP" "MAD" "MAT2x2_MATMUL_XY" "MAT2x2_MATMUL_XZ" "MAT3x3_MATMUL_XYZ" "MAT3x3_ORTHONORMALIZE" "MAT3x4_MATMUL_XYZ" "MAT3x4_MATMUL_XYZW" "MAX" "MEAN" "MEAN3" "MEAN4" "MIN" "MUL" "PROD" "RGBA_ADD_RGBA" "RGBA_DIV" "RGBA_DIV_RGBA" "RGBA_DOT_RGBA" "RGBA_LERP" "RGBA_MUL" "RGBA_MUL_RGBA" "RGBA_SUB_RGBA" "RGB_ADD" "RGB_ADD_RGB" "RGB_DISTANCE" "RGB_DIV" "RGB_DIV_RGB" "RGB_DOT_RGB" "RGB_LERP" "RGB_MUL" "RGB_MUL_RGB" "RGB_SUB_RGB" "ROUND" "SIGN" "SUB" "SUM" "XYZ_ADD_XYZ" "XYZ_CRS_XYZ" "XYZ_DIRECTION" "XYZ_DISTANCE" "XYZ_DIV" "XYZ_DIV_XYZ" "XYZ_DOT_XYZ" "XYZ_LERP" "XYZ_MAD_S_XYZ" "XYZ_MAGNITUDE" "XYZ_MUL" "XYZ_MUL_XYZ" "XYZ_SUB_XYZ" "XY_ADD_XY" "XY_CRS_XY" "XY_DIRECTION" "XY_DISTANCE" "XY_DIV" "XY_DIV_XY" "XY_DOT_XY" "XY_LERP" "XY_MAD_S_XY" "XY_MAD_XY_XY" "XY_MAGNITUDE" "XY_MUL" "XY_MUL_XY" "XY_SUB_XY" "XZ_ADD_XZ" "XZ_DIRECTION" "XZ_DISTANCE" "XZ_DIV" "XZ_DIV_XZ" "XZ_DOT_XZ" "XZ_LERP" "XZ_MAGNITUDE" "XZ_MUL" "XZ_MUL_XZ" "XZ_SUB_XZ" "abs" "acos" "add_frame_hook" "add_http_frame_hook" "angle_to_xy" "animation_frame" "any_button_press" "any_button_release" "array_value" "artist_hsv_to_rgb" "asin" "assert" "atan" "axis_aligned_draw_box" "call" "capitalized" "cbrt" "ceil" "clamp" "clone" "compose_transform" "conduit_close" "conduit_iterate" "conduit_listen" "conduit_send" "contains" "convex_hull" "copy" "cos" "cross" "debug_pause" "debug_print" "debug_watch" "decode_conduit_diagnostic_code" "deep_clone" "delay" "device_control" "direction" "disconnect_guest" "dot" "draw_bounds" "draw_corner_rect" "draw_disk" "draw_entity" "draw_line" "draw_map" "draw_map_span" "draw_physics" "draw_point" "draw_poly" "draw_previous_mode" "draw_rect" "draw_sprite" "draw_sprite_corner_rect" "draw_text" "draw_tri" "ends_with" "entity_add_child" "entity_apply_fluid_force" "entity_apply_force" "entity_apply_impulse" "entity_area" "entity_inertia" "entity_mass" "entity_move" "entity_point_vel" "entity_projected_length" "entity_remove_all" "entity_remove_child" "entity_simulate" "entity_update_children" "equivalent" "evaluate_constant_expression" "exp" "extend" "extended" "fast_remove_key" "fast_remove_value" "find" "find_max_value" "find_min_value" "find_move" "find_path" "floor" "format_number" "get_audio_status" "get_background" "get_camera" "get_clip" "get_conduit_diagnostic_code" "get_conduit_online_status" "get_map_pixel_color" "get_map_pixel_color_by_ws_coord" "get_map_sprite" "get_map_sprite_by_ws_coord" "get_mode" "get_node_netid" "get_post_effects" "get_previous_mode" "get_transform" "gray" "hash" "hsv" "hsva" "http_iterate" "http_poll" "insert" "intersect_clip" "is_array" "is_boolean" "is_function" "is_nan" "is_nil" "is_number" "is_object" "is_string" "iterate" "iterate_pairs" "iterated" "join" "keys" "last_key" "last_value" "lerp" "lerp_angle" "linstep" "load_local" "local_time" "log" "log10" "log2" "loop" "lowercase" "magnitude" "magnitude_squared" "make_array" "make_bot_gamepad" "make_conduit" "make_contact_group" "make_entity" "make_http" "make_move_finder" "make_physics" "make_random" "make_spline" "map_find_path" "map_generate_maze" "map_resize" "max" "max_value" "mid" "midi_send_raw" "min" "min_value" "noise" "now" "oscillate" "overlaps" "parse" "pass_through" "pause_menu" "penultimate_value" "perceptual_lerp_color" "perp" "physics_add_contact_callback" "physics_add_entity" "physics_attach" "physics_detach" "physics_entity_contacts" "physics_entity_has_contacts" "physics_remove_all" "physics_remove_entity" "physics_simulate" "play_sound" "pop" "pop_front" "pop_mode" "pow" "push" "push_front" "push_mode" "quit_game" "random" "random_direction2D" "random_direction3D" "random_from_distribution" "random_gaussian" "random_gaussian2D" "random_gaussian3D" "random_integer" "random_key" "random_on_circle" "random_on_cube" "random_on_sphere" "random_on_square" "random_sign" "random_truncated_gaussian" "random_truncated_gaussian2D" "random_truncated_gaussian3D" "random_value" "random_within_circle" "random_within_cube" "random_within_region" "random_within_sphere" "random_within_square" "random_within_tri" "ray_intersect" "ray_intersect_map" "remove_all" "remove_frame_hook" "remove_frame_hooks_by_mode" "remove_key" "remove_values" "replace" "reset_camera" "reset_clip" "reset_conduits" "reset_game" "reset_post_effects" "reset_transform" "resize" "resized" "resume_audio" "reverse" "reversed" "rgb" "rgb_to_xyz" "rgba" "rotation_sign" "round" "save_local" "sequence" "set_background" "set_camera" "set_clip" "set_map_sprite" "set_map_sprite_by_ws_coord" "set_mode" "set_node_netid" "set_pan" "set_pause_menu" "set_pitch" "set_playback_rate" "set_post_effects" "set_random_seed" "set_screen_size" "set_transform" "set_volume" "shuffle" "shuffled" "sign" "sign_nonzero" "sin" "size" "slice" "smootherstep" "smoothstep" "sort" "sorted" "splice" "spliced" "split" "sprite_pixel_color" "sprite_transfer_orientation" "sqrt" "start_hosting" "starts_with" "stop_audio" "stop_hosting" "string_compress" "string_decompress" "swap" "tan" "text_width" "titlecase" "todo" "transform_cs_to_ss" "transform_cs_to_ws" "transform_cs_z_to_ss_z" "transform_cs_z_to_ws_z" "transform_es_to_es" "transform_es_to_sprite_space" "transform_es_to_ws" "transform_from" "transform_map_layer_to_ws_z" "transform_map_space_to_ws" "transform_sprite_space_to_es" "transform_ss_to_cs" "transform_ss_to_ws" "transform_ss_z_to_cs_z" "transform_to" "transform_to_child" "transform_to_parent" "transform_ws_to_cs" "transform_ws_to_es" "transform_ws_to_map_space" "transform_ws_to_ss" "transform_ws_z_to_cs_z" "transform_ws_z_to_map_layer" "transform_ws_z_to_ss_z" "trim_spaces" "trunc" "type" "unparse" "unparse_hex_color" "up_y" "update_bot_gamepad" "uppercase" "utc_now" "utc_time" "values" "xy" "xy_to_angle" "xy_to_xz" "xyz" "xyz_to_rgb" "xz" "xz_to_xy" "xz_to_xyz"
; END FUNCTIONS
) 'symbols))
        )

    (font-lock-add-keywords
     'pyxlscript-mode

     ;; see:
     ;; https://www.gnu.org/software/emacs/manual/html_node/elisp/Search_002dbased-Fontification.html
     `((,keyword-exp 0 font-lock-keyword-face)
       (,builtin-exp 0 font-lock-type-face)
       (,event-exp 0 font-lock-function-name-face)

       ;; Do not treat "pop_mode" or "from" as keywords when on the same line; they are
       ("\\(pop_mode\\).+\\(from\\) " (1 font-lock-function-name-face) (2 font-lock-function-name-face))
       ("pop_mode" . font-lock-keyword-face)

       ;; Only treat "size", "mid", "min", and "max" as a built-in when
       ;; followed by a paren (otherwise it is probably a property)
       ("\\(size\\)(" . (1 font-lock-type-face))
       ("\\(min\\)(" . (1 font-lock-type-face))
       ("\\(max\\)(" . (1 font-lock-type-face))
       ("\\(mid\\)(" . (1 font-lock-type-face))
        
       ;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;
       ;; Colors:
       ("#[0-9A-Fa-f]+" . font-lock-constant-face)
       ;; The previous command for color expressions does not catch the # at the start
       ;; of a color if the color begins with a number, so explicitly add it:
       ("#" . font-lock-constant-face)

       ;; Positive and negative numbers, which are broken by the syntax table
       ("[+-]\\([0-9]+\\)"  . (1 font-lock-constant-face))

       (,literal-exp 0 font-lock-constant-face)
       
       ;; elisp regexps don't understand unicode, so we have to explicitly add them here
       ("‖" . font-lock-type-face)
       ("⌊" . font-lock-type-face)
       ("⌋" . font-lock-type-face)
       ("|" . font-lock-type-face)
       ("⌈" . font-lock-type-face)
       ("⌉" . font-lock-type-face)
       
       ("∊" . font-lock-keyword-face)
       ("∈" . font-lock-keyword-face)
       
       ("∞" . font-lock-constant-face)
       ("½" . font-lock-constant-face)
       ("⅓" . font-lock-constant-face)
       ("⅔" . font-lock-constant-face)
       ("¼" . font-lock-constant-face)
       ("¾" . font-lock-constant-face)
       ("⅕" . font-lock-constant-face)
       ("⅖" . font-lock-constant-face)
       ("⅗" . font-lock-constant-face)
       ("⅘" . font-lock-constant-face)
       ("⅙" . font-lock-constant-face)
       ("⅐" . font-lock-constant-face)
       ("⅛" . font-lock-constant-face)
       ("⅑" . font-lock-constant-face)
       ("⅒" . font-lock-constant-face)
       ("°" . font-lock-constant-face)
       ("ε" . font-lock-constant-face)
       ("π" . font-lock-constant-face)
       ("∅" . font-lock-constant-face)
       ("∞" . font-lock-constant-face)
       ("⁰" . font-lock-constant-face)
       ("¹" . font-lock-constant-face)
       ("²" . font-lock-constant-face)
       ("³" . font-lock-constant-face)
       ("⁴" . font-lock-constant-face)
       ("⁵" . font-lock-constant-face)
       ("⁶" . font-lock-constant-face)
       ("⁷" . font-lock-constant-face)
       ("⁸" . font-lock-constant-face)
       ("⁹" . font-lock-constant-face)          
       )))
  
  (set-syntax-table pyxlscript-mode-syntax-table)
  (rainbow-mode)
  ;(add-mode-hook 'pyxlscript-mode 'rainbow-mode)
  )

(provide 'pyxlscript-mode)
