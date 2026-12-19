// Confirm a Studio desktop template produced from an existing capture is exactly
// the intended change. Offline only. No call to the IOKit transport.
#import "../studio/Hardware.h"
#include <assert.h>

int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc!=2 && argc!=3) return 64;
        NSURL *path=[NSURL fileURLWithPath:@(argv[1]) isDirectory:YES];
        Snapshot base={0},draft={0},expected={0};
        assert(loadCapture(path,&base));
        expected=base;
        if (argc==3) {
            assert(!memcmp(base.bytes[MAIN]+20,(uint8_t[]){2,1,80,0,2,1,79,0},8));
            memcpy(expected.bytes[MAIN]+368,(uint8_t[]){2,4,0,0,2,8,0,0},8);
            memcpy(expected.bytes[MAIN]+380,(uint8_t[]){2,128,0,0},4);
            if (!strcmp(argv[2],"menu")) memcpy(expected.bytes[MAIN]+388,(uint8_t[]){2,64,0,0},4);
            else assert(!strcmp(argv[2],"modifiers"));
        } else {
            assert(!memcmp(base.bytes[MAIN],(uint8_t[638]){0},638));
        }
        memcpy(expected.bytes[MAIN]+20,(uint8_t[]){2,1,80,0,2,1,79,0},8);
        memcpy(expected.bytes[MAIN]+574,(uint8_t[]){170,85},2);
        NSData *bytes=NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
        NSArray *input=[NSJSONSerialization JSONObjectWithData:bytes options:0 error:NULL];
        assert(unpack(input,&draft));
        assert([pack(&draft) isEqual:input]);
        assert(validEdit(&base,&draft));
        assert(validEdit(&draft,&base));
        assert(changes(&base,&draft)==2);
        assert(!changes(&expected,&draft));
        assert([sectionNames(2) isEqual:@[@"主层键位"]]);
        puts("HS87T baseline and Studio template match the exact expected bytes. Restore accepted.");
    }
}
