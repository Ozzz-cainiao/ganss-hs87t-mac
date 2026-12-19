#!/usr/bin/env python3
"""Compare a Studio transaction, optional independent read, and sealed original. Offline."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from verify import REGIONS, verify


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def get_bytes(folder):
    require(verify(folder), 'Incomplete snapshot')
    return [(folder / r[0]).read_bytes() for r in REGIONS]


def check(session, archive, independent=None):
    original = get_bytes(archive)
    doc = json.loads((archive / 'archive.json').read_text())
    for name, digest in doc['sha256'].items():
        require(Path(name).name == name, 'Unexpected archive name')
        require(hashlib.sha256((archive / name).read_bytes()).hexdigest() == digest, 'Archive changed')
    require(original[1] == bytes(638) + bytes.fromhex('aa55'), 'Original keymap differs')
    result = json.loads((session / 'result.json').read_text())
    require(result['verified'] and result['ok'], 'No verified board write')
    require(result['attempted'] == result['accepted'] == ['主层键位'], 'Unexpected sections')
    before, after = get_bytes(session / 'before'), get_bytes(session / 'after')
    require(before == original, 'Baseline differs from original')
    target = bytearray(original[1])
    target[20:28] = bytes.fromhex('02 01 50 00 02 01 4f 00')
    target[574:576] = bytes.fromhex('aa55')
    expected = original.copy()
    expected[1] = bytes(target)
    require(after == expected, 'Unexpected bytes after write')
    if independent:
        require(get_bytes(independent) == expected, 'Independent read differs')
    print('Changed offsets', [i for i,(x,y) in enumerate(zip(original[1],after[1])) if x!=y])
    print('F4 / F5', after[1][20:28].hex(' '), '9-block sum',sum(target[:576]))
    print('All seven regions match the exact expected state.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('session',type=Path)
    parser.add_argument('--archive',type=Path,required=True,help='Archive created by backup.py')
    parser.add_argument('--independent',type=Path)
    args=parser.parse_args()
    check(args.session,args.archive,args.independent)
