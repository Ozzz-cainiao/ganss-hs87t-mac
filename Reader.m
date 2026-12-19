#import "Reader.h"
#import "Protocol.h"
#import <IOKit/hid/IOHIDManager.h>
#import <IOKit/hidsystem/IOHIDLib.h>
#include <sys/file.h>
#include <unistd.h>

#import "Device.h"

static NSString *regionTitle(unsigned i) {
    return @[@"设备信息", @"板载键位", @"参数区 12", @"参数区 16",
             @"扩展区 22", @"扩展区 26", @"宏数据"][i];
}

@interface Reader ()
@property(nonatomic, readwrite) NSURL *directory;
@property(nonatomic, readwrite) BOOL needsPermission, complete;
@property(nonatomic, readwrite) NSString *message;
@property(nonatomic) NSMutableDictionary *report;
@property(nonatomic) NSMutableArray *records;
@property(nonatomic) NSString *keys;
@property(nonatomic) NSString *macros;
@end

@implementation Reader
static bool record(void *context, unsigned i, const uint8_t *data, uint32_t sum) {
    Reader *reader = (__bridge Reader *)context;
    Region r = regions[i];
    NSUInteger size = r.blocks * REPORT_LEN;
    NSString *file = [NSString stringWithFormat:@"%02x-%s.bin", r.cmd, r.name];
    if (!HSPrivateFile([NSData dataWithBytes:data length:size], [reader.directory URLByAppendingPathComponent:file])) return false;
    BOOL marked = data[size-2] == 0xaa && data[size-1] == 0x55;
    BOOL blank = marked;
    for (NSUInteger j=0; j<size-2; j++) if (data[j]) blank = NO;
    if (r.cmd == 0x10) reader.keys = blank ? @"键位区与原厂空配置一致" : @"键位区与原厂空配置不同";
    if (r.cmd == 0x14) reader.macros = blank ? @"宏区与原厂空配置一致" : @"宏区与原厂空配置不同";
    [reader.records addObject:@{@"file":file, @"bytes":@(size), @"sum32":@(sum),
        @"deviceSumVerified":@YES, @"identicalReads":@2, @"trailerAA55":@(marked)}];
    if (reader.progress) reader.progress(i + 1 == REGION_COUNT ? @"正在保存校验结果…" :
        [NSString stringWithFormat:@"已核对 %u / %d 段，正在读取%@", i+1, REGION_COUNT, regionTitle(i+1)]);
    return true;
}

- (void)failure:(NSString *)message code:(uint32_t)code {
    self.message = message;
    if (code) self.report[@"ioReturn"] = [NSString stringWithFormat:@"0x%08x",code];
    if (code == (uint32_t)kIOReturnNotPermitted || code == (uint32_t)kIOReturnNotPrivileged) {
        self.needsPermission = YES;
        self.message = @"macOS 拒绝访问键盘。请在「隐私与安全性 → 输入监控」中允许 HS87T Reader，完全退出后重新打开。";
    }
}

- (void)readDevice:(IOHIDDeviceRef)device {
    self.report[@"usb"] = @{@"product":@"GANSS HS 87T RGB", @"vid":@"05ac", @"pid":@"0256", @"bcdDevice":@"0122"};
    self.report[@"access"] = @(IOHIDCheckAccess(kIOHIDRequestTypeListenEvent));
    IOReturn code = IOHIDDeviceOpen(device, kIOHIDOptionsTypeNone);
    if (code) {
        self.report[@"step"] = @"open";
        [self failure:[NSString stringWithFormat:@"无法打开键盘接口（0x%08x）。",code] code:code];
        return;
    }
    if (self.progress) self.progress(@"正在核对设备信息，请稍等几秒再打字。");
    Transport transport = HSFeatureLink(device);
    Trace trace = {0};
    bool ok = readHS87T(transport, &trace, record, (__bridge void *)self);
    IOHIDDeviceClose(device, kIOHIDOptionsTypeNone);
    self.report[@"step"] = @(trace.stage);
    if (!ok) {
        self.report[@"failedRegion"] = @(regions[trace.region].name);
        self.report[@"failure"] = @(trace.error);
        self.report[@"pass"] = @(trace.pass);
        self.report[@"block"] = @(trace.block);
        if (!strcmp(trace.error, "checksum")) {
            self.report[@"expected"] = @(trace.sum);
            self.report[@"received"] = @(trace.deviceSum);
        }
        if (!strcmp(trace.error, "ack")) {
            self.report[@"ack"] = [NSString stringWithFormat:@"%02x%02x%02x%02x", trace.ack[0],trace.ack[1],trace.ack[2],trace.ack[3]];
        }
        if (!strcmp(trace.error, "length")) self.report[@"length"] = @(trace.length);
        NSString *description = @{@"ack":@"应答不符", @"echo":@"设备只返回了请求",
            @"checksum":@"设备校验和不符", @"different":@"两次读取不一致", @"identity":@"设备信息不符",
            @"length":@"报告长度错误", @"send":@"请求失败", @"receive":@"接收失败",
            @"save":@"文件保存失败"}[@(trace.error)] ?: @"请求已停止";
        [self failure:[NSString stringWithFormat:@"%@读取中止（%@，%s）。已保留 %lu 个通过校验的区段。",
                       regionTitle(trace.region),description,trace.stage,(unsigned long)self.records.count] code:trace.io];
        return;
    }
    self.complete = YES;
    self.message = [NSString stringWithFormat:@"%@。%@。",self.keys,self.macros];
}

- (void)inspect {
    NSString *error = nil;
    if (!HSFindDevice(^(IOHIDDeviceRef device) { [self readDevice:device]; }, &error)) {
        self.report[@"step"] = @"match";
        self.message = error;
    }
}

- (void)run {
    NSFileManager *fm = NSFileManager.defaultManager;
    NSURL *base = [[fm URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask].firstObject
                   URLByAppendingPathComponent:@"HS87T Reader" isDirectory:YES];
    NSDictionary *attrs = @{NSFilePosixPermissions:@0700};
    if (![fm createDirectoryAtURL:base withIntermediateDirectories:YES attributes:attrs error:NULL]) {
        self.message = @"无法创建本机备份目录。"; return;
    }
    int lock = open([base URLByAppendingPathComponent:@"read.lock"].fileSystemRepresentation,
                    O_CREAT | O_RDWR | O_NOFOLLOW, 0600);
    if (lock < 0 || flock(lock, LOCK_EX | LOCK_NB) != 0) {
        if (lock >= 0) close(lock);
        self.message = @"当前无法锁定设备，请确认没有其他读取任务。"; return;
    }
    NSDateFormatter *fmt = [NSDateFormatter new];
    fmt.locale = [NSLocale localeWithLocaleIdentifier:@"en_US_POSIX"];
    fmt.dateFormat = @"yyyyMMdd-HHmmss";
    NSString *name = [NSString stringWithFormat:@"%@-%@",[fmt stringFromDate:NSDate.date],
                      [NSUUID.UUID.UUIDString substringToIndex:8]];
    NSURL *directory = [base URLByAppendingPathComponent:name isDirectory:YES];
    if (![fm createDirectoryAtURL:directory withIntermediateDirectories:NO attributes:attrs error:NULL]) {
        self.message = @"无法创建本次备份目录。"; close(lock); return;
    }
    self.directory = directory;
    self.records = [NSMutableArray array];
    self.report = [@{@"format":@1, @"regions":self.records, @"capture":name} mutableCopy];
    [self inspect];
    self.report[@"complete"] = @(self.complete);
    self.report[@"message"] = self.message;
    NSData *manifest = [NSJSONSerialization dataWithJSONObject:self.report
                        options:NSJSONWritingPrettyPrinted | NSJSONWritingSortedKeys error:NULL];
    if (!manifest || !HSPrivateFile(manifest, [self.directory URLByAppendingPathComponent:@"manifest.json"])) {
        self.complete = NO;
        self.message = @"无法保存校验报告，请检查磁盘空间。";
    }
    close(lock);
}
@end
