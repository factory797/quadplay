#!/usr/bin/env python3
# -*- python -*-

# Python standard library
import argparse, sys, os, types, shutil, tempfile, stat, fnmatch, hashlib, io, json, re, urllib.request, urllib.error, zipfile, importlib.util
from typing import Optional

import workjson
from quaddepend import quaddepend, depend_asset

# This implementation needs f-strings from Python 3.6
if (sys.version_info[0] < 3) or (sys.version_info[0] == 3 and sys.version_info[1] < 6): raise Exception("export.py requires Python 3.1 or later")

# Add the quadplay OS dependencies.py and workjson.py
sys.path.append(os.path.join(os.path.dirname(__file__), '../console/os'))
from dependencies import os_dependencies

# Returns a list of dependencies and the
# title of the game as a tuple
def get_game_dependency_list(args: argparse.Namespace, game_path: str) -> tuple[list[str], Optional[str]]:
   # Include the OS dependencies unless standalone
   depends = []   
   title = None
   
   def callback(filename: str) -> None:
      depends.append(os.path.join(os.path.dirname(game_path), filename))
      
   def title_callback(t: Optional[str]) -> None:
      nonlocal title
      title = t

   qdargs = argparse.Namespace()
   qdargs.allow_quad = not args.noquad
   qdargs.noquad     = False
   qdargs.nogame     = False
   qdargs.nohttp     = True
   qdargs.nolocal    = False
   qdargs.filename   = [game_path]
   qdargs.callback   = callback
   qdargs.docs       = False
   qdargs.title_callback = title_callback
   qdargs.quadpath   = args.quadpath
   quaddepend(qdargs)
   
   if not args.noquad:
      # Process the additional quadOS dependencies
      qdargs.root_dir = ''
      qdargs.allow_quad = True
      for url in os_dependencies.values():
         depend_asset(url, qdargs, '.')
   
   return (depends, title)


def write_text_file(filename: str, contents: str) -> None:
   f = open(filename, 'wt')
   f.write(contents)
   f.close()






def engine_quadpath(args: argparse.Namespace) -> str:
   return args.quadpath




def export_command(args: argparse.Namespace) -> None:
   export(args)




def add_engine_arguments(parser: argparse.ArgumentParser) -> None:
   pass


# Files and directories in console/ that exported games do not need, because they are
# part of the IDE only. Paths are relative to console/.
CONSOLE_IGNORE_FILES = ['launcher', 'templates',
                        'ace', 'lib/dagre.min.js',
                        'quadplay-ide*.js',
                        'quadplay-runtime-gpu.c',
                        'wraps/carbon.png', 'wraps/oak.jpg', 'wraps/strips.png', 'wraps/walnut_burl.jpg']
CONSOLE_IGNORE_PATTERNS = ('.DS_Store', '*~', '#*', '*.psd', '*.kra', 'Makefile', '*.zip', '*.pyc', '__pycache__')

# The page owns the iOS safe area insets because an iframe does not reliably
# see them. Keep the game frame out of the rounded corners and home indicator:
# above the bottom inset in portrait, between the side insets in landscape.
FRAME_STYLE = """    <style>
      #quadplayFrame {
        display: block; padding: 0; overflow: hidden; border: none;
        width: 100%; height: calc(100% - 12px - env(safe-area-inset-bottom)); margin: 12px 0 0 0;
      }
      @media (orientation: landscape) {
        #quadplayFrame {
          --side: max(env(safe-area-inset-left), env(safe-area-inset-right));
          width: calc(100% - 2 * var(--side)); height: calc(100% - 12px); margin: 12px var(--side) 0 var(--side);
        }
      }
    </style>"""


def console_ignore(quadpath: str):
   """A shutil.copytree ignore function that selects the console/ files an exported
   game ships."""
   console = os.path.join(quadpath, 'console')
   standard_ignore = shutil.ignore_patterns(*CONSOLE_IGNORE_PATTERNS)

   def ignore(dir: str, files: list[str]) -> set[str]:
      result = set(standard_ignore(dir, files))
      for f in files:
         rel_path = os.path.relpath(os.path.join(dir, f), console)
         if any(fnmatch.fnmatch(rel_path, pattern) for pattern in CONSOLE_IGNORE_FILES):
            result.add(f)
      return result
   return ignore


# Source code for the index.html page when making a standalone program
def generate_standalone(args: argparse.Namespace, out_path: str, game_path: str, game_title: str, source_game_path: str) -> None:
   # Get the favicon path and copy it
   favicon_path, is_game_icon, favicon_size = get_favicon_path(args, source_game_path)
   favicon_rel_path = copy_favicon(args, out_path, favicon_path, is_game_icon)
   
   htmlSource = f"""
<!DOCTYPE html>
<html>
  <head>
    <title>{game_title}</title>
    <meta charset="utf-8">
    <link rel="icon" href="{favicon_rel_path}">
    <link rel="icon" type="image/png" sizes="{favicon_size}x{favicon_size}" href="{favicon_rel_path}">
    <link rel="apple-touch-icon" href="{favicon_rel_path}">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="mobile-web-app-capable" content="yes">
    <!-- translucent hides content under notch -->
    <meta name="apple-mobile-web-app-status-bar-style" content="default">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
{FRAME_STYLE}
  </head>
  <body style="margin: 0; background: #000; position: absolute; top: 0; bottom: 0; left: 0; right: 0">
    <!-- fixed black box: iOS skips the top blur -->
    <div style="position: fixed; left: 0; top: 0; right: 0; height: 12px; background: #000; z-index: 10"></div>
    <iframe id="quadplayFrame" src="console/quadplay.html?fastReload=1&game={game_path}&quit=reload" allow="gamepad; fullscreen *; autoplay; screen-wake-lock" msallowfullscreen="true" allowfullscreen="true" webkitallowfullscreen="true"></iframe>
  </body>
</html>
"""
   if args.dry_run:
      print('write index.html = ', htmlSource)
   else:
      write_text_file(os.path.join(out_path, 'index.html'), htmlSource)

   # Apache honors this when AllowOverride permits it. The headers
   # make the page crossOriginIsolated so that the virtual GPU worker
   # can share its WebAssembly memory with the main thread instead of
   # copying the framebuffer every frame. Every file in the export is
   # same-origin, which require-corp permits.
   htaccessSource = """# Cross-origin isolation for SharedArrayBuffer (see the quadplay manual, Deploying Games)
<IfModule mod_headers.c>
  Header set Cross-Origin-Opener-Policy "same-origin"
  Header set Cross-Origin-Embedder-Policy "require-corp"
</IfModule>
"""
   if args.dry_run:
      print('write .htaccess = ', htaccessSource)
   else:
      write_text_file(os.path.join(out_path, '.htaccess'), htaccessSource)



def generate_remote(args: argparse.Namespace, out_path: str, game_path: str, game_title: str, source_game_path: str) -> None:
   # Get the favicon path and copy it
   favicon_path, is_game_icon, favicon_size = get_favicon_path(args, source_game_path)
   favicon_rel_path = copy_favicon(args, out_path, favicon_path, is_game_icon)
   
   htmlSource = f"""
<!DOCTYPE html>
<html>
  <head>
    <title>{game_title}</title>
    <meta charset="utf-8"/>
    <link rel="icon" href="{favicon_rel_path}">
    <link rel="icon" type="image/png" sizes="{favicon_size}x{favicon_size}" href="{favicon_rel_path}">
    <link rel="apple-touch-icon" href="{favicon_rel_path}">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="mobile-web-app-capable" content="yes">
    <!-- translucent hides content under notch -->
    <meta name="apple-mobile-web-app-status-bar-style" content="default">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
{FRAME_STYLE}
  </head>
  <body style="margin: 0; background: #000; position: absolute; top: 0; bottom: 0; left: 0; right: 0">
    <!-- fixed black box: iOS skips the top blur -->
    <div style="position: fixed; left: 0; top: 0; right: 0; height: 12px; background: #000; z-index: 10"></div>
    <script>
      document.write('<iframe id="quadplayFrame" src="https://factory797.github.io/quadplay/console/quadplay.html#fastReload=1&game=' + 
          (location + '').replace(/\\/[^/]*$/, '/') + 
          '{game_path}&quit=reload" allow="gamepad; fullscreen *; autoplay; screen-wake-lock" msallowfullscreen="true" allowfullscreen="true" webkitallowfullscreen="true"></iframe>');
    </script>
  </body>
</html>
"""
   if args.dry_run:
      print('write index.html = ', htmlSource)
   else:
      write_text_file(os.path.join(out_path, 'index.html'), htmlSource)
   

   
def resolve_game_path(args: argparse.Namespace) -> str:
    """The absolute path of the game.json named by args.game, or in the current directory.
    Exits when it does not exist."""
    game_path = os.path.abspath(args.game) if args.game else os.getcwd()
      
    # Handle the case where the argument does not end
    # in .game.json because it is a path
    if not game_path.endswith('.game.json'):
        game_path = os.path.join(game_path, os.path.basename(os.path.join(game_path, '')[:-1]) + '.game.json')

    if not os.path.isfile(game_path):
        print('ERROR: ' + game_path + ' not found.\nChange directory to your game directory or use the -g argument.')
        sys.exit(-3)
    return game_path


def prepare_out_path(args: argparse.Namespace, out_path: str, is_temporary: bool):
    """Empty `out_path` when --force is given and create it. Raises when it exists without --force,
    unless it is the temporary directory for a zipfile."""
    if os.path.exists(out_path):
        if args.force:
            shutil.rmtree(out_path)
        elif not is_temporary:
            raise RuntimeError(
                f"Path '{out_path}' exists.  To overwrite use the --force option.")

    # Create out_path if it does not exist
    if not os.path.isdir(out_path):
        if args.dry_run: print('mkdir -p ' + out_path)
        else: os.makedirs(out_path, exist_ok = True)


def copy_console(args: argparse.Namespace, out_path: str):
    """Recursively copy everything from 'console/' to out_path. Do this before copying
    individual dependencies because shutil.copytree can't take the dirs_exist_ok=True
    parameter until Python 3.8 and the dependencies create the console dir."""
    if args.dry_run:
        print('cp -r ' + os.path.join(args.quadpath, 'console') + ' ' + os.path.join(out_path, ''))
        for f in CONSOLE_IGNORE_FILES:
            print('rm -rf ' + os.path.join(out_path, 'console/' + f))
    else:             
        shutil.copytree(os.path.join(args.quadpath, 'console'),
                        os.path.join(out_path, 'console'),
                        ignore = console_ignore(args.quadpath))


def copy_dependencies(args: argparse.Namespace, game_dependency_list: list, game_path: str, out_path: str):
    """Copy each dependency to out_path. Game files go under the game's directory name and
    quadplay files keep their path relative to the quadplay directory."""
    # Strip from source
    base_path = os.path.join(os.path.dirname(game_path), '')
    # Add to dest
    out_subdir = os.path.basename(os.path.dirname(game_path))

    for src in game_dependency_list:
        if src.startswith(base_path):
            dst = os.path.join(out_path, out_subdir, src[len(base_path):])
        elif src.startswith(args.quadpath):
            dst = os.path.join(out_path, src[len(args.quadpath)+1:])
        else:
            dst = os.path.join(out_path, src)
         
        dst_dir = os.path.dirname(dst)
        # Makedirs as needed, but don't print on every single file in the dry_run
        if not os.path.isdir(dst_dir) and not args.dry_run:
            os.makedirs(dst_dir, exist_ok = True)

        if args.dry_run: print('cp ' + src + ' ' + dst)
        else: shutil.copy2(src, dst)


def make_world_readable(args: argparse.Namespace, out_path: str):
    """Make every directory readable and traversable by all users and every file readable by
    all users. The owner can write both, so that the temp dir can be deleted as well."""
    if args.dry_run:
        print('chmod -R uga+r ' + os.path.join(out_path, '*'))
        return

    dir_mode = stat.S_IRWXU | stat.S_IRGRP | stat.S_IXGRP | stat.S_IROTH | stat.S_IXOTH
    file_mode = stat.S_IRUSR | stat.S_IWUSR | stat.S_IRGRP | stat.S_IROTH
    for root, dirs, files in os.walk(out_path):
        for name in dirs:
            try:
                os.chmod(os.path.join(root, name), dir_mode)
            except OSError:
                print('Warning: could not set directory permissions on', os.path.join(root, name))

        for name in files:
            try:
                os.chmod(os.path.join(root, name), file_mode)
            except OSError:
                print('Warning: could not set read permission on', os.path.join(root, name))


def write_zipfile(args: argparse.Namespace, out_path: str):
    """Zip the contents of out_path into args.zipfile."""
    if args.dry_run:
        print('zip -c ' + args.zipfile + ' ' + out_path)
        return

    # Delete the file if it exists so that we won't zip it into itself
    if os.path.isfile(args.zipfile): os.remove(args.zipfile)
    # root_dir leaves the working directory unchanged. The quadplay server runs export
    # on a request thread, and every thread shares the working directory.
    shutil.make_archive(os.path.abspath(os.path.splitext(args.zipfile)[0]), 'zip', root_dir = out_path)
    print('Generated ' + os.path.abspath(args.zipfile))


def export(args: argparse.Namespace) -> None:
    game_path = resolve_game_path(args)
      
    if not args.outpath and not args.zipfile:
        args.zipfile = os.path.basename(game_path).replace('.game.json', '.zip')
   
    # A zipfile is built in a temporary output. Python deletes it
    # when tempdir goes out of scope at the end of export()
    tempdir = tempfile.TemporaryDirectory() if args.zipfile else None
    out_path = tempdir.name if tempdir else args.outpath
   
    out_url = os.path.basename(os.path.dirname(game_path)) + '/' + os.path.basename(game_path)

    args.quadpath = engine_quadpath(args)

    (game_dependency_list, game_title) = get_game_dependency_list(args, game_path)

    if game_title is None:
        raise RuntimeError(
            f"Game.json '{game_path}' has no title.  Add a title field before exporting.")

    prepare_out_path(args, out_path, tempdir is not None)

    if not args.noquad:
        copy_console(args, out_path)
        generate_standalone(args, out_path, out_url, game_title, game_path)
    else:
        generate_remote(args, out_path, out_url, game_title, game_path)

    copy_dependencies(args, game_dependency_list, game_path, out_path)
    make_world_readable(args, out_path)

    if args.zipfile:
        write_zipfile(args, out_path)
  
      

def get_favicon_path(args: argparse.Namespace, game_path: str) -> tuple[str, bool, int]:
    """Returns the path to the favicon to use, whether it's from the game or console, and its size."""
    base_path = os.path.dirname(game_path)
    
    # Check for label128.png first
    label128 = os.path.join(base_path, 'label128.png')
    if os.path.exists(label128):
        return label128, True, 128
        
    # Then check for label64.png
    label64 = os.path.join(base_path, 'label64.png')
    if os.path.exists(label64):
        return label64, True, 64
        
    # Default to console favicon
    return os.path.join(args.quadpath, 'console/icons/favicon-120x120.png'), False, 120

def copy_favicon(args: argparse.Namespace, out_path: str, favicon_path: str, is_game_icon: bool) -> str:
    """Copies the favicon to the output directory and returns the relative path."""
    if is_game_icon:
        # For game icons, copy to the root of the output directory
        dst = os.path.join(out_path, 'favicon.png')
        if not args.dry_run:
            shutil.copy2(favicon_path, dst)
        return 'favicon.png'
    else:
        # For console icons, copy to the console directory
        dst = os.path.join(out_path, 'console/icons/favicon-120x120.png')
        if not args.dry_run:
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(favicon_path, dst)
        return 'console/icons/favicon-120x120.png'

if __name__== '__main__':
   parser = argparse.ArgumentParser(description='Export a distributable static HTML game from a game.json game file named on the command line.\n\n', formatter_class=argparse.ArgumentDefaultsHelpFormatter)
   parser.add_argument('game', action='store', default='./', nargs='?', help='the path to the game.json file from the current directory, or the path to the directory containing it if the directory and file have the same basename.')
   parser.add_argument('-o', '--outpath', help='output to this directory instead of a zipfile. Relative to the current directory.')
   parser.add_argument('-z', '--zipfile', help='name of the zipfile, relative to the current directory. Defaults to the game name if unspecified.')
   parser.add_argument('--noquad', action='store_true', default=False, help='reduce the export size by making referencing the public quadplay distribution instead of embedding it.')
   parser.add_argument('--dry-run', '-n', action='store_true', default=False, help='print the files that would be created but do not touch the filesystem.')
   parser.add_argument('--force', '-f', action='store_true', default=False, help='Overwrite the destination if it already exists.')
   add_engine_arguments(parser)

   args = parser.parse_args()

   # Run from the quadplay path
   args.quadpath = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))

   if args.outpath and args.zipfile:
      print('ERROR: Only one of -o and -z can be specified')
      sys.exit(-2)

   export_command(args)
