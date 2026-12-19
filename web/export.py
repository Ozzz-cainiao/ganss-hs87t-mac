#!/usr/bin/env python3
"""Convert one complete Studio or Reader snapshot to a private local profile."""
import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from verify import REGIONS, verify


def profile(capture):
    if not verify(capture):
        raise ValueError("Incomplete capture")
    return dict(format="HS87T-V122-1", name="HS87T",
                bytes=[list((capture / r[0]).read_bytes()) for r in REGIONS], labels={})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("capture", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    data = profile(args.capture)
    with args.output.open("x") as file:
        json.dump(data, file, separators=(",", ":"))
    print("仅供本地使用，文件可能包含宏。", args.output)
