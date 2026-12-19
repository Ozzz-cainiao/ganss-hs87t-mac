#!/usr/bin/env python3
"""Offline check of the physical modifier slots and all other configuration bytes."""
import argparse
from pathlib import Path
from verify_spaces import get_bytes, require
import json

def check(source, result, menu_option, independent):
    old=get_bytes(source)
    require(old[1][20:28]==bytes.fromhex('0201500002014f00'), 'F4 / F5 baseline missing')
    report=json.loads((result/'result.json').read_text())
    require(report['verified'] and report['attempted']==report['accepted']==['主层键位'], 'Invalid write result')
    require(get_bytes(result/'before')==old, 'Pre-write state changed')
    slots={92:4,93:8,95:128}
    if menu_option:
        slots[97]=64
    wanted=bytearray(old[1])
    for slot,mask in slots.items():
        require(wanted[4*slot:4*slot+4]==bytes(4),'Unexpected prior mapping')
        wanted[4*slot:4*slot+4]=bytes([2,mask,0,0])
    target=old.copy()
    target[1]=bytes(wanted)
    new=get_bytes(result/'after')
    require(new==target, 'Unexpected byte in post-write state')
    if independent:
        require(get_bytes(independent)==target,'Independent read differs')
    print('Modified slots',sorted(slots))
    print('F4 and F5',new[1][20:28].hex(' '),'Fn',new[1][384:388].hex(' '))
    print('All 5184 bytes match, active map byte sum',sum(wanted[:576]))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('session',type=Path)
    p.add_argument('--source',type=Path,required=True)
    p.add_argument('--menu-option',action='store_true')
    p.add_argument('--independent',type=Path)
    args=p.parse_args()
    check(args.source,args.session,args.menu_option,args.independent)
