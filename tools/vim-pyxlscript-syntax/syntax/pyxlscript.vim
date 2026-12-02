" Vim syntax file
" Language:	Quadplay (pyxlscript)
" Maintainer:	Stephan Steinbach 
" Credits:	Based on python.vim by Neil Schemenauer <nas@pyxlscript.ca> + the
"           emacs file by Morgan McGuire.
"
" For version 5.x: Clear all syntax items.
" For version 6.x: Quit when a syntax file was already loaded.
if version < 600
  syntax clear
elseif exists("b:current_syntax")
  finish
endif

" @TODO: the comment after a comment should be colored like a comment

" We need nocompatible mode in order to continue lines with backslashes.
" Original setting will be restored.
let s:cpo_save = &cpo
set cpo&vim

" Capture the modes and separators
syn match pyxlscriptModeLine '^init$\n^─\+$\|^enter$\n^─\+$\|^frame$\n^─\+$\|^leave$\n^─\+$' 

" BEGIN CONSTANTS GENERATED CODE
syn keyword pyxlscriptLiteral ASSETS CONSTANTS CREDITS HOST_CODE IDE_USER QUADPLAY_INFO SCREEN_SIZE SOURCE_LOCATION VIEW_ARRAY epsilon game_frames gamepad_array infinity joy mode_frames nan nil pi touch ° ¼ ½ ¾ ε ξ π ⅐ ⅑ ⅒ ⅓ ⅔ ⅕ ⅖ ⅗ ⅘ ⅙ ⅛ ∅ ∞
" END CONSTANTS

syn keyword pyxlscriptBoolean true false

" BEGIN FUNCTIONS GENERATED CODE
syn keyword pyxlscriptBuiltIn ABS ADD CEIL CLAMP DIV FLOOR LERP MAD MAT2x2_MATMUL_XY MAT2x2_MATMUL_XZ MAT3x3_MATMUL_XYZ MAT3x3_ORTHONORMALIZE MAT3x4_MATMUL_XYZ MAT3x4_MATMUL_XYZW MAX MEAN MEAN3 MEAN4 MIN MUL PROD RGBA_ADD_RGBA RGBA_DIV RGBA_DIV_RGBA RGBA_DOT_RGBA RGBA_LERP RGBA_MUL RGBA_MUL_RGBA RGBA_SUB_RGBA RGB_ADD RGB_ADD_RGB RGB_DISTANCE RGB_DIV RGB_DIV_RGB RGB_DOT_RGB RGB_LERP RGB_MUL RGB_MUL_RGB RGB_SUB_RGB ROUND SIGN SUB SUM XYZ_ADD_XYZ XYZ_CRS_XYZ XYZ_DIRECTION XYZ_DISTANCE XYZ_DIV XYZ_DIV_XYZ XYZ_DOT_XYZ XYZ_LERP XYZ_MAD_S_XYZ XYZ_MAGNITUDE XYZ_MUL XYZ_MUL_XYZ XYZ_SUB_XYZ XY_ADD_XY XY_CRS_XY XY_DIRECTION XY_DISTANCE XY_DIV XY_DIV_XY XY_DOT_XY XY_LERP XY_MAD_S_XY XY_MAD_XY_XY XY_MAGNITUDE XY_MUL XY_MUL_XY XY_SUB_XY XZ_ADD_XZ XZ_DIRECTION XZ_DISTANCE XZ_DIV XZ_DIV_XZ XZ_DOT_XZ XZ_LERP XZ_MAGNITUDE XZ_MUL XZ_MUL_XZ XZ_SUB_XZ abs acos add_frame_hook add_http_frame_hook angle_to_xy animation_frame any_button_press any_button_release array_value artist_hsv_to_rgb asin assert atan axis_aligned_draw_box call capitalized cbrt ceil clamp clone compose_transform conduit_close conduit_iterate conduit_listen conduit_send convex_hull copy cos cross debug_pause debug_print debug_watch decode_conduit_diagnostic_code deep_clone delay device_control direction disconnect_guest dot draw_bounds draw_corner_rect draw_disk draw_entity draw_line draw_map draw_map_span draw_physics draw_point draw_poly draw_previous_mode draw_rect draw_sprite draw_sprite_corner_rect draw_text draw_tri ends_with entity_add_child entity_apply_fluid_force entity_apply_force entity_apply_impulse entity_area entity_inertia entity_mass entity_move entity_point_vel entity_projected_length entity_remove_all entity_remove_child entity_simulate entity_update_children equivalent evaluate_constant_expression exp extend extended fast_remove_key fast_remove_value find find_max_value find_min_value find_move find_path floor format_number get_audio_status get_background get_camera get_clip get_conduit_diagnostic_code get_conduit_online_status get_map_pixel_color get_map_pixel_color_by_ws_coord get_map_sprite get_map_sprite_by_ws_coord get_mode get_node_netid get_post_effects get_previous_mode get_transform gray hash hsv hsva http_iterate http_poll insert intersect_clip is_array is_boolean is_function is_nan is_nil is_number is_object is_string iterate iterate_pairs iterated join keys last_key last_value lerp lerp_angle linstep load_local local_time log log10 log2 loop lowercase magnitude magnitude_squared make_array make_bot_gamepad make_conduit make_contact_group make_entity make_http make_move_finder make_physics make_random make_spline map_find_path map_generate_maze map_resize max max_value mid midi_send_raw min min_value noise now oscillate overlaps parse pass_through pause_menu penultimate_value perceptual_lerp_color perp physics_add_contact_callback physics_add_entity physics_attach physics_detach physics_entity_contacts physics_entity_has_contacts physics_remove_all physics_remove_entity physics_simulate play_sound pop pop_front pop_mode pow push push_front push_mode quit_game random random_direction2D random_direction3D random_from_distribution random_gaussian random_gaussian2D random_gaussian3D random_integer random_key random_on_circle random_on_cube random_on_sphere random_on_square random_sign random_truncated_gaussian random_truncated_gaussian2D random_truncated_gaussian3D random_value random_within_circle random_within_cube random_within_region random_within_sphere random_within_square random_within_tri ray_intersect ray_intersect_map remove_all remove_frame_hook remove_frame_hooks_by_mode remove_key remove_values replace reset_camera reset_clip reset_conduits reset_game reset_post_effects reset_transform resize resized resume_audio reverse reversed rgb rgb_to_xyz rgba rotation_sign round save_local sequence set_background set_camera set_clip set_map_sprite set_map_sprite_by_ws_coord set_mode set_node_netid set_pan set_pause_menu set_pitch set_playback_rate set_post_effects set_random_seed set_screen_size set_transform set_volume shuffle shuffled sign sign_nonzero sin size slice smootherstep smoothstep sort sorted splice spliced split sprite_pixel_color sprite_transfer_orientation sqrt start_hosting starts_with stop_audio stop_hosting string_compress string_decompress swap tan text_width titlecase todo transform_cs_to_ss transform_cs_to_ws transform_cs_z_to_ss_z transform_cs_z_to_ws_z transform_es_to_es transform_es_to_sprite_space transform_es_to_ws transform_from transform_map_layer_to_ws_z transform_map_space_to_ws transform_sprite_space_to_es transform_ss_to_cs transform_ss_to_ws transform_ss_z_to_cs_z transform_to transform_to_child transform_to_parent transform_ws_to_cs transform_ws_to_es transform_ws_to_map_space transform_ws_to_ss transform_ws_z_to_cs_z transform_ws_z_to_map_layer transform_ws_z_to_ss_z trim_spaces trunc type unparse unparse_hex_color up_y update_bot_gamepad uppercase utc_now utc_time values xy xy_to_angle xy_to_xz xyz xyz_to_rgb xz xz_to_xy xz_to_xyz
syn match pyxlscriptBuiltIn /<contains>/
" END FUNCTIONS

syn match pyxlscriptColor "#[0-9A-Fa-f]+"

" BEGIN KEYWORDS GENERATED CODE
syn keyword pyxlscriptStatement NaN args arguments as async auto await because begin bitand bitashl bitnot bitor bitshl bitshr bitxor break catch class const constructor cont continue coroutine default deg delete do elif end enum extern final finally freeze from function get global go goto has implements import include inherits interface launch_game let local main mod mode module new nonlocal null otherwise package preserve preserving_transform private protected prototype public require requires ret return seal set show static strict template throw to to_string try unless use using var when with yield
" END KEYWORDS


syn keyword pyxlscriptStatement	def nextgroup=pyxlscriptDef skipwhite
syn keyword pyxlscriptConditional if else then
syn keyword pyxlscriptRepeat	for while until
syn keyword pyxlscriptOperator	and in is not or ∊ ∈ at xor

syn match   pyxlscriptDef
      \ "\%(\%(def\s\)\s*\)\@<=\h\%(\w\|\.\)*" contained

syn match   pyxlscriptComment	"//.*$" contains=pyxlscriptTodo,@Spell
syn keyword pyxlscriptTodo		FIXME NOTE NOTES TODO XXX contained

syn region  pyxlscriptString
      \ start=+[uU]\=\z(['"]\)+ end="\z1" skip="\\\\\|\\\z1"
      \ contains=pyxlscriptEscape,@Spell
syn region  pyxlscriptString
      \ start=+[uU]\=\z('''\|"""\)+ end="\z1" keepend
      \ contains=pyxlscriptEscape,pyxlscriptSpaceError,pyxlscriptDoctest,@Spell
syn region  pyxlscriptRawString
      \ start=+[uU]\=[rR]\z(['"]\)+ end="\z1" skip="\\\\\|\\\z1"
      \ contains=@Spell
syn region  pyxlscriptRawString
      \ start=+[uU]\=[rR]\z('''\|"""\)+ end="\z1" keepend
      \ contains=pyxlscriptSpaceError,pyxlscriptDoctest,@Spell

syn match   pyxlscriptEscape	+\\[abfnrtv'"\\]+ contained
syn match   pyxlscriptEscape	"\\\o\{1,3}" contained
syn match   pyxlscriptEscape	"\\x\x\{2}" contained
syn match   pyxlscriptEscape	"\%(\\u\x\{4}\|\\U\x\{8}\)" contained
" pyxlscript allows case-insensitive Unicode IDs: http://www.unicode.org/charts/
syn match   pyxlscriptEscape	"\\N{.\{-}}" contained
syn match   pyxlscriptEscape	"\\$"

" It is very important to understand all details before changing the
" regular expressions below or their order.
" The word boundaries are *not* the floating-point number boundaries
" because of a possible leading or trailing decimal point.
" The expressions below ensure that all valid number literals are
" highlighted, and invalid number literals are not.  For example,
"
" - a decimal point in '4.' at the end of a line is highlighted,
" - a second dot in 1.0.0 is not highlighted,
" - 08 is not highlighted,
" - 08e0 or 08j are highlighted,
"
" and so on, as specified in the 'pyxlscript Language Reference'.
" http://docs.pyxlscript.org/reference/lexical_analysis.html#numeric-literals
if !exists("pyxlscript_no_number_highlight")
  " numbers (including longs and complex)
  syn match   pyxlscriptNumber	"\<0[oO]\=\o\+[Ll]\=\>"
  syn match   pyxlscriptNumber	"\<0[xX]\x\+[Ll]\=\>"
  syn match   pyxlscriptNumber	"\<0[bB][01]\+[Ll]\=\>"
  syn match   pyxlscriptNumber	"\<\%([1-9]\d*\|0\)[Ll]\=\>"
  syn match   pyxlscriptNumber	"\<\d\+[jJ]\>"
  syn match   pyxlscriptNumber	"\<\d\+[eE][+-]\=\d\+[jJ]\=\>"
  syn match   pyxlscriptNumber
	\ "\<\d\+\.\%([eE][+-]\=\d\+\)\=[jJ]\=\%(\W\|$\)\@="
  syn match   pyxlscriptNumber
	\ "\%(^\|\W\)\@<=\d*\.\d\+\%([eE][+-]\=\d\+\)\=[jJ]\=\>"
endif


if exists("pyxlscript_space_error_highlight")
  " trailing whitespace
  syn match   pyxlscriptSpaceError	display excludenl "\s\+$"
  " mixed tabs and spaces
  syn match   pyxlscriptSpaceError	display " \+\t"
  syn match   pyxlscriptSpaceError	display "\t\+ "
endif


" Sync at the beginning of class, function, or method definition.
syn sync match pyxlscriptSync grouphere NONE "^\s*\%(function\)\s\+\h\w*\s*("

if version >= 508 || !exists("did_pyxlscript_syn_inits")
  if version <= 508
    let did_pyxlscript_syn_inits = 1
    command -nargs=+ HiLink hi link <args>
  else
    command -nargs=+ HiLink hi def link <args>
  endif

  " The default highlight links.  Can be overridden later.
  HiLink pyxlscriptStatement	Statement
  HiLink pyxlscriptConditional	Conditional
  HiLink pyxlscriptRepeat		Repeat
  HiLink pyxlscriptOperator		Operator
  HiLink pyxlscriptFunction		Function
  HiLink pyxlscriptComment		Comment
  HiLink pyxlscriptTodo		    Todo
  HiLink pyxlscriptString		String
  HiLink pyxlscriptRawString	String
  HiLink pyxlscriptLiteral      Number
  HiLink pyxlscriptBoolean      Boolean
  HiLink pyxlscriptEscape		Special
  HiLink pyxlscriptModeLine		Special
  HiLink pyxlscriptBuiltIn	Function
  if !exists("pyxlscript_no_number_highlight")
    HiLink pyxlscriptNumber		Number
  endif
  if !exists("pyxlscript_no_builtin_highlight")
    HiLink pyxlscriptBuiltIn	Function
  endif
  if exists("pyxlscript_space_error_highlight")
    HiLink pyxlscriptSpaceError	Error
  endif

  delcommand HiLink
endif

let b:current_syntax = "pyxlscript"

" @TODO: turn this back on before being done
let &cpo = s:cpo_save
unlet s:cpo_save

" vim:set sw=2 sts=2 ts=8 noet:
