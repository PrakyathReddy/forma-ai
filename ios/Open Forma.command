#!/usr/bin/python3
"""Open the local Forma test build in an iPhone simulator from Finder."""
import json
import plistlib
import subprocess
import sys
from pathlib import Path

BUNDLE = "ai.beyondmatter.forma"
STAGED = Path(__file__).resolve().parent / "Generated" / "Simulator" / "Forma.app"


def simctl(*args, optional=False):
    result = subprocess.run(
        ["xcrun", "simctl", *args], capture_output=True, text=True, timeout=120
    )
    if result.returncode:
        if optional:
            return ""
        raise RuntimeError(result.stderr.strip() or f"Could not run simctl {args[0]}.")
    return result.stdout.strip()


def build_number(app):
    with (app / "Info.plist").open("rb") as file:
        info = plistlib.load(file)
    if (info.get("CFBundleIdentifier") != BUNDLE
            or "iPhoneSimulator" not in info.get("CFBundleSupportedPlatforms", [])):
        raise RuntimeError("Expected a Forma AI simulator build. Run Forma in Xcode first.")
    return tuple(map(int, info["CFBundleVersion"].split(".")))


def main():
    devices = json.loads(simctl("list", "-j", "devices", "available"))["devices"]
    phones = [
        phone for runtime, entries in devices.items()
        if ".iOS-" in runtime and int(runtime.split(".iOS-")[-1].split("-")[0]) >= 17
        for phone in entries
        if phone["deviceTypeIdentifier"].split(".")[-1].startswith("iPhone-")
        and phone.get("isAvailable", True)
    ]
    if not phones:
        raise RuntimeError("Choose an iPhone running iOS 17 or later in Xcode’s Device Hub.")
    phone = max(phones, key=lambda d: (
        d["state"] == "Booted", d.get("lastUsedAt", ""), d["name"] == "iPhone 18 Pro"
    ))
    device = phone["udid"]
    print(f"Opening Forma AI on the simulated {phone['name']}…", flush=True)
    simctl("bootstatus", device, "-b")
    installed = simctl("get_app_container", device, BUNDLE, "app", optional=True)
    if STAGED.is_dir():
        latest = build_number(STAGED)
        if not installed or build_number(Path(installed)) < latest:
            simctl("install", device, str(STAGED))
    elif not installed:
        raise RuntimeError("Open Forma.xcodeproj and run the Forma scheme on the iPhone simulator once.")
    simctl("launch", device, BUNDLE)
    subprocess.run(["open", f"devices://device/open?id={device}"], check=True)


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, KeyError, plistlib.InvalidFileException,
            subprocess.SubprocessError) as error:
        print(f"Forma could not open. {error}", file=sys.stderr)
        if sys.stdin.isatty():
            input("Press Return to close.")
        sys.exit(1)
