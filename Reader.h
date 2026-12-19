#import <Foundation/Foundation.h>

@interface Reader : NSObject
@property(nonatomic, readonly) NSURL *directory;
@property(nonatomic, readonly) BOOL needsPermission, complete;
@property(nonatomic, readonly) NSString *message;
@property(nonatomic, copy) void (^progress)(NSString *);
- (void)run;
@end
