#import <Foundation/Foundation.h>
#import "Studio.h"
NSURL *support(void);
NSURL *original(void);
NSArray *pack(const Snapshot *snapshot);
BOOL unpack(NSArray *input, Snapshot *out);
BOOL preserveFirst(NSURL *dir, NSURL *destination, const Snapshot *snapshot);
BOOL loadCapture(NSURL *dir,Snapshot *out);
NSArray *sectionNames(unsigned mask);
NSDictionary *operate(NSData *baseline, NSData *target, void (^update)(NSString *));
