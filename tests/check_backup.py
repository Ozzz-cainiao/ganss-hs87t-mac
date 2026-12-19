"""Offline-only checks with temporary, synthetic files."""
from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
import tempfile
import unittest

from verify import REGIONS, verify, load_reference, key_slots


class BackupTest(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.capture = Path(root.name)
        self.manifest = self.capture / "manifest.json"
        self.report = {
            "format": 1, "complete": True, "message": "test fixture",
            "usb": dict(product="GANSS HS 87T RGB", vid="05ac", pid="0256", bcdDevice="0122"),
            "regions": [],
        }
        for name, offset, length, _ in REGIONS:
            data = bytearray(length)
            if offset == 0x9000:
                data[4:10] = bytes.fromhex("ac0556022201")
            data[-2:] = b"\xaa\x55"
            (self.capture / name).write_bytes(data)
            self.report["regions"].append(dict(
                file=name, bytes=length, sum32=sum(data),
                identicalReads=2, deviceSumVerified=True, trailerAA55=True,
            ))

    def check(self):
        self.manifest.write_text(json.dumps(self.report))
        with redirect_stdout(StringIO()):
            return verify(self.capture)

    def test_complete(self):
        self.assertTrue(self.check())

    def test_partial(self):
        self.report.update(complete=False, regions=self.report["regions"][:1])
        self.assertFalse(self.check())

    def test_bad_sum(self):
        self.report["regions"][1]["sum32"] += 1
        with self.assertRaises(ValueError):
            self.check()

    def test_missing_region(self):
        self.report["regions"].pop()
        with self.assertRaises(ValueError):
            self.check()

    def test_bad_path(self):
        self.report["regions"][0]["file"] = "../invalid"
        with self.assertRaises(ValueError):
            self.check()

    def test_wrong_version(self):
        self.report["usb"]["bcdDevice"] = "0102"
        with self.assertRaises(ValueError):
            self.check()

    def test_no_unrecognized_reference(self):
        with self.assertRaises(ValueError):
            load_reference(self.capture / REGIONS[0][0])

    def test_slots(self):
        mock = bytearray(65536)
        mock[0x5BAA+32] = 0x3D
        mock[0x5BAA+40] = 0x3E
        mock[0x5B02+32] = 5
        mock[0x5B02+40] = 6
        self.assertEqual(list(key_slots(mock)), [("F4", 5), ("F5", 6)])


if __name__ == "__main__":
    unittest.main()
