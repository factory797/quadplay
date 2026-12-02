#!/usr/bin/env python

# Python standard library
import argparse, os, filecmp
from typing import Any, Iterable, Optional

import workjson as json


__doc__ = """ A tool for linting quadplay game projects for finaling.  """


KEYS_TO_APPEAR_IN_FILES = ["assets", "constants"]

REPORT_MAP = {
    "unused_stuff": ("Unused things in game.json['{}']", "map"),
    "no_license": ("Assets without a license", "list"),
    "no_such_file": ("Assets whose files do not exist", "list"),
    "no_preview_png": (
        "No preview.png!\n  Press shift+f8 to record a small gameplay preview for the launcher.",
        "bool"
    ),
    "no_label_64": (
        "no label64 image.  Press Shift+F6 while the game is running in the IDE.",
        "bool"
    ),
    "no_label_128": (
        "no label128 image.  Press Shift+F6 while the game is running in the IDE.",
        "bool"
    ),
    "default_label_64": (
        "Default label64.  For a default image, press Shift+F6 while the game is running in the IDE, copy the image to the project directory.  Otherwise look in the manual for instructions on how to make your own.",
        "bool"
    ),
    "default_label_128": (
        "Default label128.  For a default image, press Shift+F6 while the game is running in the IDE, copy the image to the project directory.  Otherwise look in the manual for instructions on how to make your own.",
        "bool"
    ),
}


def parse_args():
    """ parse arguments out of sys.argv """
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.ArgumentDefaultsHelpFormatter
    )
    parser.add_argument(
        "-d",
        "--dryrun",
        action="store_true",
        default=False,
        help="dryrun mode - print what *would* be done"
    )
    parser.add_argument(
        '-f',
        '--field',
        nargs='*',
        default=REPORT_MAP.keys(),
        help="Fields in the report to include."
    )
    parser.add_argument(
        '-g',
        '--game',
        type=str,
        default=None,
        help='Name of the game to lint.'
    )
    parser.add_argument(
        '-l',
        '--license-audit',
        action="store_true",
        default=False,
        help='Print out an audit of all the licenses used in the project.'
    )
    parser.add_argument(
        '-m',
        '--mode',
        choices=["report", "manifest", "subdirs"],
        default="report",
        help='Which mode of operation.  Report: print a report and quit.  Manifest: print the manifest of relevant files for this project.',
    )

    return parser.parse_args()


def _fetch_asset_path(blob: dict[str, Any], asset: str) -> str:
    # fetch the target file out
    blob_dir = os.path.dirname(asset)
    return os.path.join(blob_dir, blob["url"])


def _game_json_path(game_name: Optional[str], verbose: bool) -> str:
    if not game_name:
        game_name = os.path.basename(os.getcwd())
        if verbose:
            print(f"detected game: {game_name}")

    game_json_path = game_name if game_name.endswith(".game.json") else f"{game_name}.game.json"

    if not os.path.exists(game_json_path):
        raise RuntimeError(
            f"No such game.json: {game_json_path}.  Linter expects to run in the same directory as the game.json for the project to lint."
        )
    return game_json_path


# The script, mode, and raw constant files of the game, excluding built-in quad:// scripts
def _source_files(game_data: dict[str, Any]) -> list[str]:
    files = [f for f in game_data["scripts"] if not f.startswith("quad://")]
    files.extend(("{}.pyxl".format(m) for m in game_data["modes"]))
    files.extend(
        thing.get("url")
        for thing in game_data["constants"].values()
        if isinstance(thing, dict)
        and thing["type"] == "raw"
        and thing.get("url") is not None
    )
    return files


# Add to `report` each key of KEYS_TO_APPEAR_IN_FILES that no file in `files` contains
def _report_unused(report: dict[str, Any], game_data: dict[str, Any], files: list[str]) -> None:
    all_text = ""
    for f in files:
        if f.startswith("quad://"):
            continue

        with open(f, encoding='utf-8', errors='replace') as fi:
            all_text += fi.read()

    for bucket in KEYS_TO_APPEAR_IN_FILES:
        for key in game_data[bucket].keys():
            if key not in all_text:
                report.setdefault(
                    "unused_stuff",
                    {}
                ).setdefault(bucket, []).append(key)


# Add each asset and its data file to `files` and each missing file or license to `report`.
# Returns the assets of each license.
def _audit_assets(report: dict[str, Any], game_data: dict[str, Any], files: list[str]) -> dict[str, list[str]]:
    licenses = {}
    for asset in game_data["assets"].values():
        if asset.startswith('quad://'):
            continue

        if not os.path.exists(asset):
            report.setdefault("no_such_file", []).append(asset)
            continue

        files.append(asset)

        with open(asset, encoding='utf-8', errors='replace') as fi:
            blob = json.loads(fi.read())

        lic = blob.get("license")
        if not lic or lic.lower() == "none":
            report.setdefault("no_license", []).append(asset)
        else:
            licenses.setdefault(blob['license'], []).append(asset)

        asset_path = _fetch_asset_path(blob, asset)
        if not os.path.exists(asset_path):
            report.setdefault("no_such_file", []).append(asset_path)
        else:
            files.append(asset_path)
    return licenses


# Add to `report` the missing preview and each label that is missing or identical to the launcher default
def _report_labels(report: dict[str, Any]) -> None:
    if not os.path.exists('preview.png'):
        report["no_preview_png"] = True

    for lblres in [64, 128]:
        lblpath = f'label{lblres}.png'
        default_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "console", "launcher", lblpath))
        if not os.path.exists(lblpath):
            report[f"no_label_{lblres}"] = True
        elif filecmp.cmp(lblpath, default_path):
            report[f"default_label_{lblres}"] = True


def lint_game(game_name: Optional[str] = None, license_audit: bool = False, verbose: bool = False) -> dict[str, Any]:
    game_json_path = _game_json_path(game_name, verbose)

    with open(game_json_path, encoding="utf-8", errors="replace") as fi:
        game_data = json.loads(fi.read())

    # A game.json may omit either key; the engine loader substitutes empty for an absent one.
    game_data.setdefault("scripts", [])
    game_data.setdefault("constants", {})

    report = {}
    files = _source_files(game_data)
    _report_unused(report, game_data, files)
    licenses = _audit_assets(report, game_data, files)

    files.append(game_json_path)
    report["files"] = files

    if license_audit:
        report['license_audit'] = licenses

    _report_labels(report)
    return report


def print_report(report: dict[str, Any], fields: Iterable[str], license_audit: bool) -> None:
    if license_audit:
        for license in report['license_audit']:
            print("License: '{}'".format(license))
            for fname in report["license_audit"][license]:
                print("  {}".format(fname))

    found_errors = False

    for report_field in REPORT_MAP:
        if report_field not in fields or not report.get(report_field):
            continue

        found_errors = True

        (label, kind) = REPORT_MAP[report_field]
        if kind == "list":
            print("{}:".format(label))
            for child in report.get(report_field, []):
                print("  {}".format(child))
        elif kind == "map":
            for thing, child in report[report_field].items():
                print("{}:".format(label.format(thing)))
                for key in child:
                    print("  {}".format(key))
        elif kind == "bool":
            if report[report_field]:
                print(label)

    if not found_errors:
        print("Project Linter didn't detect any problems.")


def main():
    args = parse_args()

    report = lint_game(args.game, args.license_audit, args.mode == "report")

    if args.mode == "manifest":
        # print all the local files this project uses (ie not quad:// stuff)
        print(" ".join(report["files"]))
    elif args.mode == "subdirs":
        # print out local subdirectories
        # filter out empty stuff
        dirs = (
            d for d in set(
                os.path.dirname(fp) for fp in report["files"]
            ) if d
        )

        print(" ".join(dirs))
    else:
        print_report(report, args.field, args.license_audit)


if __name__ == '__main__':
    main()
