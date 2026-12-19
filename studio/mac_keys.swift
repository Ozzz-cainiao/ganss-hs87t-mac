// Local macOS settings for an HS87T AA V1.22 in USB Mac mode or via its G receiver.
// No key event access. Run with swift mac_keys.swift --status.
// macOS identifies keyboards here by vendor, product and country, not USB serial.
import Foundation

typealias Pair = [String:Int]
let wiredPref = "com.apple.keyboard.modifiermapping.1452-598-0" as CFString
let radioPref = "com.apple.keyboard.modifiermapping.7847-104-0" as CFString
let source = "HIDKeyboardModifierMappingSrc"
let target = "HIDKeyboardModifierMappingDst"
let menu: Pair = [source:0x700000065, target:0xff00000003]
let f6: Pair = [source:0x70000003f, target:0x10000009b]
// AppleHIDKeyboard's 1452:598 FnFunctionUsageMap, excluding the two
// desktop shortcuts already on the keyboard. F6 and Menu are host overrides.
let radio: [Pair] = [
    [source:0x70000003a, target:0xff0100000021],
    [source:0x70000003b, target:0xff0100000020],
    [source:0x70000003c, target:0xff0100000010],
    f6,
    [source:0x700000040, target:0xc000000b4],
    [source:0x700000041, target:0xc000000cd],
    [source:0x700000042, target:0xc000000b3],
    [source:0x700000043, target:0xc000000e2],
    [source:0x700000044, target:0xc000000ea],
    [source:0x700000045, target:0xc000000e9],
    menu
]

enum Failure: Error { case unknownFormat, conflict, failedSave, badArgument }

func updated(_ current: [Pair], _ action: String) throws -> [Pair] {
    var next = current
    guard next.allSatisfy({ $0.count == 2 && $0[source] != nil && $0[target] != nil }) else {
        throw Failure.unknownFormat
    }
    switch action {
    case "--status", "--radio-status": break
    case "--enable-menu", "--enable-f6", "--enable-radio":
        let additions = action == "--enable-radio" ? radio : [action == "--enable-menu" ? menu : f6]
        for new in additions {
            guard !next.contains(where: { $0[source] == new[source] && $0 != new }) else { throw Failure.conflict }
            if !next.contains(new) { next.append(new) }
        }
    case "--remove-menu": next.removeAll { $0 == menu }
    case "--remove-f6": next.removeAll { $0 == f6 }
    case "--remove-both": next.removeAll { $0 == menu || $0 == f6 }
    case "--remove-radio": next.removeAll { radio.contains($0) }
    default: throw Failure.badArgument
    }
    return next
}

func load(_ pref: CFString) throws -> [Pair]? {
    guard let data = CFPreferencesCopyValue(pref, kCFPreferencesAnyApplication, kCFPreferencesCurrentUser, kCFPreferencesCurrentHost) else { return nil }
    guard let pairs = data as? [Pair] else { throw Failure.unknownFormat }
    return pairs
}

func backupRadio(_ original: [Pair]?, _ after: [Pair]) throws {
    let fm = FileManager.default
    let dir = fm.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/HS87T Studio/MacKeys")
    try fm.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    let file = dir.appendingPathComponent("7847-104-0-\(UUID().uuidString).plist")
    let snapshot: [String:Any] = ["key":radioPref, "date":Date(), "existed":original != nil,
                                  "before":original ?? [], "planned":after]
    let data = try PropertyListSerialization.data(fromPropertyList:snapshot, format:.xml, options:0)
    try data.write(to:file, options:.withoutOverwriting)
    guard try Data(contentsOf:file) == data else { throw Failure.failedSave }
    print("仅接收器的原始偏好备份 \(file.path)")
}

func run() throws {
    guard CommandLine.arguments.count == 2 else { throw Failure.badArgument }
    let action = CommandLine.arguments[1]
    if action == "--test" {
        let other: Pair = [source:0x700000039, target:0x700000029]
        let custom: Pair = [source:0x70000003f, target:0x70000003e]
        let add = try updated([other,menu],"--enable-f6")
        let twice = try updated(add,"--enable-f6")
        let kept = try updated([other,menu,custom],"--remove-both")
        let undo = try updated(add,"--remove-both")
        precondition(add == [other,menu,f6] && twice == add && kept == [other,custom] && undo == [other])
        do { _ = try updated([custom],"--enable-f6"); throw Failure.failedSave }
        catch Failure.conflict {}
        let enabled = try updated([other,menu],"--enable-radio")
        let repeated = try updated(enabled,"--enable-radio")
        let removed = try updated(enabled + [custom],"--remove-radio")
        let sources = Set(radio.compactMap { $0[source] })
        precondition(sources.count == 11 && !sources.contains(0x70000003d) && !sources.contains(0x70000003e))
        precondition(enabled.count == 12 && repeated == enabled && removed == [other,custom])
        do { _ = try updated([custom],"--enable-radio"); throw Failure.failedSave }
        catch Failure.conflict {}
        print("Offline preference tests passed")
        return
    }
    let receiver = ["--enable-radio", "--radio-status", "--remove-radio"].contains(action)
    let pref = receiver ? radioPref : wiredPref
    let original = try load(pref)
    let before = original ?? []
    let after = try updated(before, action)
    if after != before {
        if receiver { try backupRadio(original, after) }
        guard try load(pref) == original else { throw Failure.conflict }
        CFPreferencesSetValue(pref, after.isEmpty ? nil : after as CFArray, kCFPreferencesAnyApplication, kCFPreferencesCurrentUser, kCFPreferencesCurrentHost)
        guard CFPreferencesSynchronize(kCFPreferencesAnyApplication, kCFPreferencesCurrentUser, kCFPreferencesCurrentHost), (try load(pref) ?? []) == after else {
            throw Failure.failedSave
        }
        print(receiver ? "偏好已更新。请重插 2.4G 接收器。" : "偏好已更新。请在键盘没有读写时重插 USB。")
    }
    if receiver {
        print("本机 7847-104-0 · 2.4G 已保存 \(radio.filter { after.contains($0) }.count)/\(radio.count) · 共 \(after.count) 条")
        return
    }
    print("本机 1452-598-0 · Menu → 🌐 \(after.contains(menu) ? "已保存" : "未设置") · F6 → 勿扰 \(after.contains(f6) ? "已保存" : "未设置")")
}
do { try run() } catch {
    fputs("HS87T 本机偏好检查未通过，操作停止。\(error)\n", stderr)
    exit(1)
}
