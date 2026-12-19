"""Inspect the active filters on the two HS87T services. No HID input access."""
import argparse
import json
import plistlib
import subprocess

MENU = (0x700000065, 0xff00000003)
F6 = (0x70000003f, 0x10000009b)


def radio_expected():
    """Build the expected destinations independently from the installed Mac driver."""
    path = '/System/Library/Extensions/AppleHIDKeyboard.kext/Contents/Info.plist'
    with open(path, 'rb') as file:
        entries = plistlib.load(file)['IOKitPersonalities'].values()
    table, = [e['FnFunctionUsageMap'] for e in entries
              if (e.get('VendorID'), e.get('ProductID')) == (1452, 598)]
    # Apple stores usage pairs with the page in the top half of a 32-bit number.
    values = [int(value, 0) for value in table.split(',')]
    usages = [((value >> 16) << 32) | (value & 0xffff) for value in values]
    wanted = {0x700000039 + key for key in (1, 2, 3, 7, 8, 9, 10, 11, 12)}
    actions = {(s, d) for s, d in zip(usages[::2], usages[1::2]) if s in wanted}
    if len(values) % 2 or {s for s, _ in actions} != wanted or len(actions) != len(wanted):
        raise ValueError('Unrecognized Apple wired function key table')
    return actions | {MENU, F6}


def services(radio=False):
    product, vid, pid = ('USB Dongle', 7847, 104) if radio else ('HS 87T RGB', 1452, 598)
    filt = dict(Product=product, Transport='USB', ProductID=pid, VendorID=vid)
    if radio:
        filt.update(PrimaryUsagePage=1, PrimaryUsage=6)
    report = subprocess.check_output(['/usr/bin/hidutil','list','--matching',json.dumps(filt)], text=True)
    lines = report.split('Devices:',1)[0].splitlines()
    rows = [row for line in lines if product in line and len(row := line.split()) > 6
            and row[0:2] == [hex(vid),hex(pid)] and row[6] == 'USB']
    if len({row[2] for row in rows}) != 1:
        raise ValueError('Expected a single connected HS87T or receiver')
    return {int(row[5],16) for row in rows}


def inspect(radio=False):
    ids = services(radio)
    if len(ids) != 2:
        raise ValueError('Expected two HS87T keyboard services')
    data = plistlib.loads(subprocess.check_output(['/usr/bin/hidutil','dump','services','-f','xml']))
    records = data['ServiceRecords']
    for r in records:
        rid = r.get('IORegistryEntryID', r.get('RegistryID'))
        if isinstance(rid, str):
            rid = int(rid, 0)
        if rid not in ids:
            continue
        for f in r.get('ServiceFilterDebug',[]):
            plugin = f.get('plugin',{})
            if 'HIDKeyboardModifierMappingPairs' not in plugin:
                continue
            active = {(p['Src'], p['Dst']) for p in plugin['HIDKeyboardModifierMappingPairs']}
            temporary = plugin.get('UserKeyMapping',[])
            print(f'{rid:#x}  Menu to Globe = {MENU in active}, F6 to DND = {F6 in active}, saved active = {len(active)}, temporary rules = {len(temporary)}')
            yield rid, active, temporary


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--f6', action='store_true')
    mode.add_argument('--radio', action='store_true', help='Check the 2.4 GHz receiver instead of the wired keyboard')
    args = parser.parse_args()
    result = list(inspect(args.radio))
    if len({r[0] for r in result}) != 2 or any(temp for _, _, temp in result):
        raise SystemExit('Missing keyboard filter or unexpected temporary mapping')
    if args.radio:
        expected = radio_expected()
        for rid, active, _ in result:
            print(f'{rid:#x}  {len(expected & active)}/{len(expected)} match the wired actions')
            if active != expected:
                raise SystemExit(f'Receiver differs: missing={expected-active}, extra={active-expected}')
    elif any(MENU not in act or ((F6 in act) != args.f6) for _,act,_ in result):
        raise SystemExit('Active HS87T mappings differ from expected values')
