// Verify first-read archival against synthetic snapshots. No IOKit operations.
#import "../studio/Hardware.h"
#include <assert.h>
int main(void) {
    @autoreleasepool {
        NSFileManager *fm=NSFileManager.defaultManager;
        NSURL *root=[NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:NSUUID.UUID.UUIDString] isDirectory:YES];
        NSURL *src=[root URLByAppendingPathComponent:@"before" isDirectory:YES];
        NSURL *dst=[root URLByAppendingPathComponent:@"original" isDirectory:YES];
        assert([fm createDirectoryAtURL:src withIntermediateDirectories:YES attributes:nil error:NULL]);
        Snapshot base={0},disk;
        memcpy(base.bytes[INFO]+4,"\xac\x05\x56\x02\x22\x01",6);
        NSMutableArray *rows=[NSMutableArray array];
        for(unsigned i=0;i<TOTAL;i++) {
            NSString *name=[NSString stringWithFormat:@"%02x-%s.bin",regions[i].cmd,regions[i].name];
            NSData *data=[NSData dataWithBytes:base.bytes[i] length:regionSize(i)];
            assert([data writeToURL:[src URLByAppendingPathComponent:name] atomically:YES]);
            unsigned sum=0;
            for(size_t j=0;j<regionSize(i);j++) sum+=base.bytes[i][j];
            [rows addObject:@{@"file":name,@"identicalReads":@2,@"deviceSumVerified":@YES,@"sum32":@(sum)}];
        }
        assert(!preserveFirst(src,dst,&base));
        assert(![fm fileExistsAtPath:dst.path]);
        NSData *m=[NSJSONSerialization dataWithJSONObject:@{@"complete":@YES,@"regions":rows} options:0 error:NULL];
        assert([m writeToURL:[src URLByAppendingPathComponent:@"manifest.json"] atomically:YES]);
        assert(preserveFirst(src,dst,&base));
        assert(loadCapture(dst,&disk)&&!changes(&base,&disk));
        Snapshot second=base;
        second.bytes[MAIN][20]=2;
        assert(preserveFirst(src,dst,&second));
        assert(loadCapture(dst,&disk)&&!changes(&base,&disk));
        assert([fm removeItemAtURL:root error:NULL]);
        puts("First backup: invalid input refused, verified copy retained.");
    }
}
