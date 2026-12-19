#import "Device.h"
#include <unistd.h>

static id property(IOHIDDeviceRef d, NSString *key) {
    return (__bridge id)IOHIDDeviceGetProperty(d, (__bridge CFStringRef)key);
}

static BOOL matchesHS(IOHIDDeviceRef d) {
    static const uint8_t expected[] = {
        0x05,0x01,0x09,0x06,0xa1,0x01,0x05,0x07,0x19,0xe0,0x29,0xe7,0x15,0x00,0x25,0x01,
        0x75,0x01,0x95,0x08,0x81,0x02,0x95,0x01,0x75,0x08,0x81,0x01,0x95,0x05,0x75,0x01,
        0x05,0x08,0x19,0x01,0x29,0x05,0x91,0x02,0x95,0x01,0x75,0x03,0x91,0x01,0x05,0x07,
        0x19,0x00,0x2a,0xff,0x00,0x95,0x05,0x75,0x08,0x15,0x00,0x26,0xff,0x00,0x81,0x00,
        0x05,0xff,0x09,0x03,0x75,0x08,0x95,0x01,0x81,0x02,0x05,0x0c,0x09,0x00,0x15,0x80,
        0x25,0x7f,0x95,0x40,0x75,0x08,0xb1,0x02,0xc0
    };
    return [property(d, @"Manufacturer") isEqual:@"GANSS"] &&
        [property(d, @"Product") isEqual:@"HS 87T RGB"] &&
        [property(d, @"VersionNumber") isEqual:@0x0122] &&
        [property(d, @"MaxFeatureReportSize") isEqual:@64] &&
        ![property(d, @"Built-In") boolValue] &&
        [property(d, @"ReportDescriptor") isEqual:[NSData dataWithBytes:expected length:sizeof expected]];
}

static uint32_t sendFeature(void *ctx, const uint8_t *data) {
    return IOHIDDeviceSetReport(ctx, kIOHIDReportTypeFeature, 0, data, REPORT_LEN);
}
static uint32_t getFeature(void *ctx, uint8_t *data, size_t *length) {
    CFIndex count = REPORT_LEN;
    IOReturn code = IOHIDDeviceGetReport(ctx, kIOHIDReportTypeFeature, 0, data, &count);
    *length = count > 0 ? (size_t)count : 0;
    return code;
}
static void pauseMS(unsigned ms) { usleep(ms * 1000); }

BOOL HSPrivateFile(NSData *data, NSURL *url) {
    int fd = open(url.fileSystemRepresentation, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0600);
    if (fd < 0) return NO;
    size_t pos = 0;
    while (pos < data.length) {
        ssize_t n = write(fd, (const uint8_t *)data.bytes + pos, data.length - pos);
        if (n < 0 && errno == EINTR) continue;
        if (n <= 0) break;
        pos += n;
    }
    int syncResult = fsync(fd);
    int result = close(fd);
    if (pos == data.length && syncResult == 0 && result == 0) return YES;
    unlink(url.fileSystemRepresentation);
    return NO;
}

Transport HSFeatureLink(IOHIDDeviceRef device) {
    return (Transport){device, sendFeature, getFeature, pauseMS};
}

BOOL HSFindDevice(void (^use)(IOHIDDeviceRef), NSString **error) {
    IOHIDManagerRef m = IOHIDManagerCreate(NULL, kIOHIDManagerOptionDoNotLoadProperties |
                                               kIOHIDManagerOptionDoNotSaveProperties);
    if (!m) { *error = @"无法创建 USB 设备管理器。"; return NO; }
    NSDictionary *filter = @{@"VendorID":@0x05ac, @"ProductID":@0x0256, @"PrimaryUsagePage":@1,
                             @"PrimaryUsage":@6, @"Transport":@"USB"};
    IOHIDManagerSetDeviceMatching(m, (__bridge CFDictionaryRef)filter);
    NSSet *devices = CFBridgingRelease(IOHIDManagerCopyDevices(m));
    NSUInteger count = 0;
    IOHIDDeviceRef target = NULL;
    for (id object in devices) {
        IOHIDDeviceRef d = (__bridge IOHIDDeviceRef)object;
        if (matchesHS(d)) { target = d; ++count; }
    }
    if (count != 1) {
        *error = count ? @"检测到多把相同型号的键盘，请只连接一把。" :
            @"没有找到匹配的键盘。请用 USB 连接干电池版 HS87T V1.22 并切至 Mac 模式。";
    } else {
        use(target);
    }
    CFRelease(m);
    return count == 1;
}
