"""Preserve a verified, private, immutable-by-convention copy before configuring HS87T."""
import argparse
import hashlib
import json
import os
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from verify import REGIONS, verify



def archive(first, second, destination):
    if not verify(first) or not verify(second):
        raise ValueError("Both original captures must be complete")
    files = {}
    for name, _, size, _ in REGIONS:
        data = (first / name).read_bytes()
        if len(data) != size or data != (second / name).read_bytes():
            raise ValueError("Capture mismatch: " + name)
        files[name] = data
    files["manifest.json"] = (second / "manifest.json").read_bytes()
    checks = {name: hashlib.sha256(data).hexdigest() for name, data in files.items()}
    files["archive.json"] = (json.dumps(dict(captures=[first.name, second.name], sha256=checks),
                                        indent=2, sort_keys=True) + "\n").encode()
    if not destination.exists():
        destination.parent.mkdir(mode=0o700, exist_ok=True)
        destination.mkdir(mode=0o700)
        for name, data in files.items():
            path = destination / name
            with path.open("xb") as f:
                f.write(data)
                f.flush()
                os.fsync(f.fileno())
            path.chmod(0o400)
        destination.chmod(0o500)
    for name, data in files.items():
        path = destination / name
        if path.is_symlink() or path.read_bytes() != data:
            raise ValueError("Archive mismatch: " + name)
    print("Verified", destination)
    print("Keymap SHA-256", checks["10-keymap.bin"])


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("first", type=Path)
    parser.add_argument("second", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    if args.first.samefile(args.second):
        parser.error("Choose two independent captures")
    archive(args.first, args.second, args.destination)
