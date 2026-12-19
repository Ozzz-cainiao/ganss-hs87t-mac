#!/usr/bin/env python3
"""Check an HS87T Reader capture offline. No HID calls or updater execution."""
import argparse
import hashlib
import json
from pathlib import Path

BASE = Path.home() / "Library/Application Support/HS87T Reader"
IMAGE_SHA256 = "d441024a166c3bc8774a4496f0ddffa57faa481ca64ed825dadf8342e1aaa52f"
REGIONS = [
    ("05-identity.bin", 0x9000, 128, "设备信息"),
    ("10-keymap.bin", 0x90C0, 640, "板载键位"),
    ("12-params-12.bin", 0x9340, 64, "参数 12"),
    ("16-params-16.bin", 0x9080, 64, "参数 16"),
    ("22-extra-22.bin", 0x9380, 576, "扩展 22"),
    ("26-extra-26.bin", 0xA200, 576, "扩展 26"),
    ("14-macros.bin", 0x95C0, 3136, "宏数据"),
]


def load_reference(path):
    raw = path.read_bytes()
    marker = bytes.fromhex("e0170020495500004d55000021080000")
    offset = raw.find(marker)
    image = raw[offset:offset + 65536]
    if offset < 0 or hashlib.sha256(image).hexdigest() != IMAGE_SHA256:
        raise ValueError("参考文件与已核对的 HS87T 干电池 V1.22 镜像不符。")
    return image


def key_slots(image):
    # Firmware 0x3322..0x333e and 0x1fce..0x205e share the same matrix index.
    # The HID usage and configuration slot come from different tables.
    for label, usage in (("F4", 0x3D), ("F5", 0x3E)):
        matrix = image[0x5BAA:0x5BAA+160]
        if matrix.count(usage) != 1:
            raise ValueError(f"{label} 在参考键位表中不唯一。")
        yield label, image[0x5B02 + matrix.index(usage)]


def describe_keys(data, image):
    for label, slot in key_slots(image):
        entry = data[4*slot:4*slot+4]
        if len(entry) != 4:
            raise ValueError("槽位超出键位区。")
        # A non-zero record need not actually be enabled by the firmware.
        state = "空" if entry == bytes(4) else "有数据，是否启用尚未验证"
        print(f"       {label}  槽位 {slot}  {state}")


def verify(capture, image=None):
    report = json.loads((capture / "manifest.json").read_text())
    rows = report["regions"]
    if report["format"] != 1 or len(rows) > len(REGIONS):
        raise ValueError("读取记录格式错误。")
    if report["complete"] and len(rows) != len(REGIONS):
        raise ValueError("读取记录缺少区段。")
    if rows and report.get("usb") != dict(product="GANSS HS 87T RGB", vid="05ac", pid="0256", bcdDevice="0122"):
        raise ValueError("读取记录中的设备与目标型号不符。")
    total = 0
    for row, (name, offset, length, label) in zip(rows, REGIONS):
        if (row["file"] != name or row["bytes"] != length or row["identicalReads"] != 2 or
                row["deviceSumVerified"] is not True):
            raise ValueError(f"{label} 的记录不符合双读规则。")
        file = capture / name
        if file.is_symlink() or not file.is_file() or file.stat().st_size != length:
            raise ValueError(f"{label} 文件缺失或长度不符。")
        data = file.read_bytes()
        if sum(data) != row["sum32"] or data.endswith(b"\xaa\x55") != row["trailerAA55"]:
            raise ValueError(f"{label} 文件与读取记录不一致。")
        if offset == 0x9000 and data[4:10] != bytes.fromhex("ac0556022201"):
            raise ValueError("设备信息中的 USB 标识或版本不一致。")
        total += len(data)
        status = "记录校验通过"
        if image is not None:
            ref = image[offset:offset+length]
            different = sum(a != b for a, b in zip(data, ref))
            status += f"，与更新包相差 {different} 字节" if different else "，与更新包逐字节一致"
        print(f"{label:<5} {length:4} B  {status}")
        if image is not None and offset in (0x90C0, 0xA200):
            describe_keys(data, image)
    print(f"已核对 {len(rows)}/{len(REGIONS)} 段，共 {total} 字节。")
    if not report["complete"]:
        print("本次读取没有完成。", report["message"])
    return report["complete"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("capture", type=Path, nargs="?", help="含 manifest.json 的目录，默认选择最近一次尝试")
    parser.add_argument("--factory", type=Path, help="可选，干电池版 V1.22 更新包的路径，仅作字节对照")
    args = parser.parse_args()
    try:
        capture = args.capture
        if capture is None:
            latest = max(BASE.glob("*/manifest.json"), default=None)
            if latest is None:
                raise ValueError("没有找到读取记录。")
            capture = latest.parent
        print("检查", capture)
        return 0 if verify(capture, load_reference(args.factory) if args.factory else None) else 2
    except (ValueError, KeyError, TypeError, OSError) as exc:
        print("检查失败", exc)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
