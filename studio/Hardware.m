#import "Hardware.h"
#import "../Device.h"
#import <sys/file.h>
#import <unistd.h>

NSURL *support(void) {
    return [[NSFileManager.defaultManager URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask].firstObject
            URLByAppendingPathComponent:@"HS87T Studio" isDirectory:YES];
}
NSURL *original(void) {
    // Respect an early installation's separately archived reference.
    NSURL *legacy=[[support() URLByDeletingLastPathComponent] URLByAppendingPathComponent:@"HS87T Spaces/Original-V122" isDirectory:YES];
    if ([NSFileManager.defaultManager fileExistsAtPath:legacy.path]) return legacy;
    return [support() URLByAppendingPathComponent:@"Original-V122" isDirectory:YES];
}
NSArray *sectionNames(unsigned mask) {
    NSArray *all=@[@"设备信息",@"主层键位",@"灯效",@"Fn 模式",@"逐键灯光",@"Fn 层键位",@"宏库"];
    NSMutableArray *out=[NSMutableArray array];
    for (unsigned i=0;i<TOTAL;i++) if (mask & (1u<<i)) [out addObject:all[i]];
    return out;
}
static NSString *fileName(unsigned i) {
    return [NSString stringWithFormat:@"%02x-%s.bin",regions[i].cmd,regions[i].name];
}
NSArray *pack(const Snapshot *s) {
    NSMutableArray *all=[NSMutableArray array];
    for (unsigned i=0;i<TOTAL;i++) {
        NSMutableArray *a=[NSMutableArray array];
        for (size_t j=0;j<regionSize(i);j++) [a addObject:@(s->bytes[i][j])];
        [all addObject:a];
    }
    return all;
}
BOOL unpack(NSArray *input, Snapshot *s) {
    if (![input isKindOfClass:NSArray.class] || input.count!=TOTAL) return NO;
    memset(s,0,sizeof(*s));
    for (unsigned i=0;i<TOTAL;i++) {
        NSArray *a=input[i];
        if (![a isKindOfClass:NSArray.class] || a.count!=regionSize(i)) return NO;
        for (size_t j=0;j<a.count;j++) {
            NSNumber *v=a[j];
            if (![v isKindOfClass:NSNumber.class] || v.doubleValue!=v.unsignedCharValue) return NO;
            s->bytes[i][j]=v.unsignedCharValue;
        }
    }
    return YES;
}
BOOL loadCapture(NSURL *dir,Snapshot *out) {
    NSData *m=[NSData dataWithContentsOfURL:[dir URLByAppendingPathComponent:@"manifest.json"]];
    id doc=m?[NSJSONSerialization JSONObjectWithData:m options:0 error:NULL]:nil;
    if (![doc isKindOfClass:NSDictionary.class] || ![doc[@"complete"] isEqual:@YES] ||
        ![doc[@"regions"] isKindOfClass:NSArray.class] || [doc[@"regions"] count]!=TOTAL) return NO;
    memset(out,0,sizeof(*out));
    for (unsigned i=0;i<TOTAL;i++) {
        NSString *name=fileName(i);
        NSDictionary *row=doc[@"regions"][i];
        NSData *bytes=[NSData dataWithContentsOfURL:[dir URLByAppendingPathComponent:name]];
        if (bytes.length!=regionSize(i) || ![row isKindOfClass:NSDictionary.class] ||
            ![row[@"file"] isEqual:name] || ![row[@"identicalReads"] isEqual:@2] ||
            ![row[@"deviceSumVerified"] isEqual:@YES]) return NO;
        memcpy(out->bytes[i],bytes.bytes,bytes.length);
        unsigned sum=0;
        for (size_t j=0;j<bytes.length;j++) sum+=out->bytes[i][j];
        if (![row[@"sum32"] isEqual:@(sum)]) return NO;
    }
    return !memcmp(out->bytes[INFO]+4,"\xac\x05\x56\x02\x22\x01",6);
}

// Only called with an already verified, freshly saved "before" directory.
// Stage the copy next to the destination. Never replace an earlier backup.
BOOL preserveFirst(NSURL *dir, NSURL *destination, const Snapshot *s) {
    NSFileManager *fm=NSFileManager.defaultManager;
    Snapshot disk;
    if ([fm fileExistsAtPath:destination.path]) return loadCapture(destination,&disk);
    NSURL *stage=[destination.URLByDeletingLastPathComponent URLByAppendingPathComponent:
                    [@".capture-" stringByAppendingString:NSUUID.UUID.UUIDString] isDirectory:YES];
    if (![fm copyItemAtURL:dir toURL:stage error:NULL]) return NO;
    if (loadCapture(stage,&disk) && !changes(s,&disk) &&
        [fm moveItemAtURL:stage toURL:destination error:NULL]) return YES;
    [fm removeItemAtURL:stage error:NULL];
    return NO;
}

typedef struct {
    __unsafe_unretained NSURL *dir;
    __unsafe_unretained void (^update)(NSString *);
    Snapshot *out;
    bool writing;
} Context;
static bool saveSnapshot(void *opaque,const Snapshot *s,bool after) {
    Context *ctx=opaque;
    NSURL *dir=[ctx->dir URLByAppendingPathComponent:after?@"after":@"before" isDirectory:YES];
    if (![NSFileManager.defaultManager createDirectoryAtURL:dir withIntermediateDirectories:NO
              attributes:@{NSFilePosixPermissions:@0700} error:NULL]) return false;
    NSMutableArray *rows=[NSMutableArray array];
    for (unsigned i=0;i<TOTAL;i++) {
        NSUInteger len=regionSize(i);
        const uint8_t *p=s->bytes[i];
        NSString *name=fileName(i);
        if (!HSPrivateFile([NSData dataWithBytes:p length:len],[dir URLByAppendingPathComponent:name])) return false;
        unsigned sum=0;
        for (size_t j=0;j<len;j++) sum+=p[j];
        [rows addObject:@{@"file":name,@"bytes":@(len),@"identicalReads":@2,
           @"deviceSumVerified":@YES,@"sum32":@(sum),@"trailerAA55":@(p[len-2]==0xaa && p[len-1]==0x55)}];
    }
    NSDictionary *manifest=@{@"format":@1,@"regions":rows,@"complete":@YES,@"capture":dir.lastPathComponent,
           @"usb":@{@"product":@"GANSS HS 87T RGB",@"vid":@"05ac",@"pid":@"0256",@"bcdDevice":@"0122"}};
    NSData *json=[NSJSONSerialization dataWithJSONObject:manifest options:NSJSONWritingPrettyPrinted error:NULL];
    if (!json || !HSPrivateFile(json,[dir URLByAppendingPathComponent:@"manifest.json"])) return false;
    Snapshot disk;
    if (!loadCapture(dir,&disk) || changes(s,&disk)) return false;
    if (!after && !preserveFirst(dir,original(),s)) return false;
    *ctx->out=*s;
    if (!after && ctx->writing) ctx->update(@"备份已核对，正在检查差异、写入并回读…");
    return true;
}

static NSDictionary *fail(NSString *why) { return @{@"type":@"error",@"hardware":@YES,@"message":why}; }

NSDictionary *operate(NSData *baseline, NSData *target, void (^update)(NSString *)) {
    if (target && (baseline.length!=sizeof(Snapshot) || target.length!=sizeof(Snapshot)))
        return fail(@"没有可信的设备基准，请先读取键盘。");
    NSFileManager *fm=NSFileManager.defaultManager;
    NSURL *lockURL=[[support() URLByDeletingLastPathComponent] URLByAppendingPathComponent:@"HS87T Reader/read.lock"];
    if (![fm createDirectoryAtURL:lockURL.URLByDeletingLastPathComponent withIntermediateDirectories:YES
                     attributes:@{NSFilePosixPermissions:@0700} error:NULL]) return fail(@"无法打开设备锁目录。");
    int lock=open(lockURL.fileSystemRepresentation,O_CREAT|O_RDWR|O_NOFOLLOW,0600);
    if (lock<0 || flock(lock,LOCK_EX|LOCK_NB)!=0) {
        if (lock>=0) close(lock);
        return fail(@"其他读取器正在访问键盘，请稍后再试。");
    }
    NSDateFormatter *fmt=[NSDateFormatter new];
    fmt.locale=[NSLocale localeWithLocaleIdentifier:@"en_US_POSIX"];
    fmt.dateFormat=@"yyyyMMdd-HHmmss";
    NSString *name=[NSString stringWithFormat:@"%@-%@",[fmt stringFromDate:NSDate.date],[NSUUID.UUID.UUIDString substringToIndex:8]];
    NSURL *dir=[support() URLByAppendingPathComponent:[@"Sessions/" stringByAppendingString:name] isDirectory:YES];
    if (![fm createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:@{NSFilePosixPermissions:@0700} error:NULL]) {
        close(lock); return fail(@"无法建立本机备份目录。");
    }
    __block NSDictionary *response=nil;
    NSString *why=nil;
    BOOL found=HSFindDevice(^(IOHIDDeviceRef d) {
        IOReturn code=IOHIDDeviceOpen(d,kIOHIDOptionsTypeNone);
        if (code) {
            response=fail([NSString stringWithFormat:@"无法访问 HS87T（0x%08x）。请允许输入监控，退出后再打开。",code]);
            return;
        }
        Snapshot actual={0};
        Context ctx={dir,update,&actual,target!=nil};
        Result r;
        bool ok=transact(HSFeatureLink(d),(Plan){&ctx,saveSnapshot,baseline.bytes,target.bytes},&r);
        IOHIDDeviceClose(d,kIOHIDOptionsTypeNone);
        NSDictionary *info=@{@"ok":@(ok),@"verified":@(r.verified),@"phase":@(r.phase),
          @"readProtocol":@"direct-v122",
          @"stage":@(r.trace.stage),@"error":r.trace.error?@(r.trace.error):@"",
          @"io":@(r.trace.io),@"block":@(r.trace.block),@"segment":@(regions[r.trace.region].name),
          @"attempted":sectionNames(r.attempted),@"accepted":sectionNames(r.accepted)};
        BOOL logged=HSPrivateFile([NSJSONSerialization dataWithJSONObject:info options:NSJSONWritingPrettyPrinted error:NULL],
                      [dir URLByAppendingPathComponent:@"result.json"]);
        if (ok) {
            response=@{@"type":@"capture",@"bytes":pack(&actual),@"session":name,@"written":@(r.verified),
                       @"message":r.verified?@"写入成功，7 个区段已全部回读核对。":@"已从键盘读取，7 个区段均通过双读校验。",
                       @"logged":@(logged)};
        } else {
            NSString *reason=@{@"backup":@"本机备份未通过复核，已停止。",@"stale":@"键盘内容已变化，请重新读取。没有写入。",
             @"invalid":@"不支持的变更，未写入。",@"unbind-first":@"先解除待删除宏的按键绑定并写入，再删除该宏。",
             @"changed-region":@"回读与计划不符，请检查备份。",@"post-save":@"回读一致，但写后备份保存失败。"}[info[@"error"]];
            if (!reason) reason=[NSString stringWithFormat:@"操作中止（%s / %s / %s）。",r.phase,r.trace.stage,r.trace.error];
            if (r.attempted && !r.verified) reason=[reason stringByAppendingString:@" 可能只写入了一部分，不要反复写入。"];
            if (!strcmp(r.phase,"write") || (r.attempted && !r.verified))
                reason=[reason stringByAppendingString:@" 操作已停止，请退出程序，拔下 USB 线，等 5 秒再接回，重新读取核对。"];
            response=fail(reason);
        }
    },&why);
    close(lock);
    if (!found) return fail(why);
    return response ?: fail(@"没有读取结果。");
}
