"""Read only the cached USB interface details and counts for this HS87T setup.

No HID opens, input callbacks, event taps, report payloads, or configuration
writes. Compare snapshots just before/after a deliberate physical key test.
"""
import plistlib
import subprocess
import time


def walk(node):
    yield node
    for child in node.get("IORegistryEntryChildren", []):
        yield from walk(child)


def usage_pages(buf):
    """Usage Page globals in the attached device's short HID descriptors."""
    i = 0
    pages = set()
    while i < len(buf):
        tag = buf[i]
        i += 1
        if tag == 0xfe:
            if i + 2 > len(buf):
                raise ValueError("truncated long item")
            count = buf[i]
            i += 2
        else:
            count = (0, 1, 2, 4)[tag & 3]
        if i + count > len(buf):
            raise ValueError("truncated report descriptor")
        if tag & 0xfc == 4:
            pages.add(int.from_bytes(buf[i:i+count], 'little'))
        i += count
    return pages


def inspect(name, vid, pid):
    data = subprocess.check_output(["/usr/sbin/ioreg", "-a", "-l", "-r", "-n", name])
    found = False
    for dev in plistlib.loads(data) if data.strip() else []:
        if (dev.get("USB Product Name"), dev.get("idVendor"), dev.get("idProduct")) != (name, vid, pid):
            continue
        found = True
        print(f"{name} {vid:04x}:{pid:04x} USB ID {dev.get('IORegistryEntryID',0):#x}")
        for port in dev.get("IORegistryEntryChildren", []):
            entries = list(walk(port))
            hid = next((n for n in entries if n.get('ReportDescriptor')), None)
            if not hid:
                continue
            pages = usage_pages(hid['ReportDescriptor'])
            counters = [n['DebugState'] for n in entries if isinstance(n.get('DebugState'), dict)]
            reports = sum(x.get('InputReportCount', 0) for x in counters)
            events = sum(x.get('EnqueueEventCount', 0) for x in counters)
            notify = sum(x.get('EventQueue', {}).get('NotificationCount', 0) for x in counters)
            power = sorted({k for n in entries for k in n if 'battery' in k.lower()})
            print(f"  if{port.get('bInterfaceNumber','?')} {hid['PrimaryUsagePage']:04x}:{hid['PrimaryUsage']:02x}"
                  f"  inputs={reports} events={events} notifications={notify}"
                  f"  featureMax={hid.get('MaxFeatureReportSize', 0)}"
                  f"  pages={','.join(f'{p:04x}' for p in sorted(pages))}"
                  f"  batteryKeys={power}  AppleFnMap={any('FnFunctionUsageMap' in n for n in entries)}")
    if not found:
        print(f"{name} {vid:04x}:{pid:04x} not enumerated")


if __name__ == "__main__":
    print(time.strftime("%F %T"))
    inspect("USB Dongle", 0x1ea7, 0x0068)
    inspect("HS 87T RGB", 0x05ac, 0x0256)
