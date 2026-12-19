#include <sys/stat.h>
#import <Cocoa/Cocoa.h>
#import <IOKit/hidsystem/IOHIDLib.h>
#import "Reader.h"

@interface Controller : NSObject <NSApplicationDelegate>
@property(nonatomic) NSWindow *window;
@property(nonatomic) NSTextField *status, *detail;
@property(nonatomic) NSButton *start, *reveal, *settings;
@property(nonatomic) NSProgressIndicator *spinner;
@property(nonatomic) NSURL *latest;
@property(nonatomic) BOOL busy;
@end

@implementation Controller
- (NSTextField *)label:(NSString *)s rect:(NSRect)f size:(CGFloat)pt weight:(NSFontWeight)weight secondary:(BOOL)secondary {
    NSTextField *v = [NSTextField wrappingLabelWithString:s];
    v.frame = f;
    v.font = [NSFont systemFontOfSize:pt weight:weight];
    if (secondary) v.textColor = NSColor.secondaryLabelColor;
    [self.window.contentView addSubview:v];
    return v;
}

- (NSButton *)button:(NSString *)name action:(SEL)action x:(CGFloat)x width:(CGFloat)w {
    NSButton *b = [NSButton buttonWithTitle:name target:self action:action];
    b.frame = NSMakeRect(x, 21, w, 34);
    [self.window.contentView addSubview:b];
    return b;
}

- (void)applicationDidFinishLaunching:(NSNotification *)note {
    NSMenu *bar = [NSMenu new];
    NSMenuItem *app = [NSMenuItem new];
    [bar addItem:app];
    NSMenu *menu = [NSMenu new];
    [menu addItemWithTitle:@"退出 HS87T Reader" action:@selector(terminate:) keyEquivalent:@"q"];
    app.submenu = menu;
    NSApp.mainMenu = bar;

    self.window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,532,314)
        styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable
        backing:NSBackingStoreBuffered defer:NO];
    self.window.title = @"HS87T Reader";
    self.window.releasedWhenClosed = NO;
    NSImageView *icon = [NSImageView imageViewWithImage:[NSImage imageWithSystemSymbolName:@"keyboard"
                                                             accessibilityDescription:@"键盘"]];
    icon.symbolConfiguration = [NSImageSymbolConfiguration configurationWithPointSize:32 weight:NSFontWeightRegular];
    icon.contentTintColor = NSColor.controlAccentColor;
    icon.frame = NSMakeRect(26,236,55,50);
    [self.window.contentView addSubview:icon];
    [self label:@"HELLO GANSS   HS87T" rect:NSMakeRect(94,255,408,31) size:22 weight:NSFontWeightSemibold secondary:NO];
    [self label:@"干电池版   ·   V1.22   ·   USB 有线   ·   Mac 模式" rect:NSMakeRect(95,232,415,22)
           size:13 weight:NSFontWeightRegular secondary:YES];
    NSBox *line = [[NSBox alloc] initWithFrame:NSMakeRect(28,215,476,1)];
    line.boxType = NSBoxSeparator;
    [self.window.contentView addSubview:line];
    self.status = [self label:@"准备读取板载配置" rect:NSMakeRect(28,168,446,26) size:17 weight:NSFontWeightSemibold secondary:NO];
    self.spinner = [[NSProgressIndicator alloc] initWithFrame:NSMakeRect(480,174,18,18)];
    self.spinner.style = NSProgressIndicatorStyleSpinning;
    self.spinner.controlSize = NSControlSizeSmall;
    self.spinner.displayedWhenStopped = NO;
    [self.window.contentView addSubview:self.spinner];
    self.detail = [self label:@"键位、参数和宏数据会各读两遍。校验通过的原始数据仅保存在本机，请妥善保管备份。"
          rect:NSMakeRect(28,100,475,60) size:14 weight:NSFontWeightRegular secondary:NO];
    [self label:@"只读工具，不记录按键，不修改键盘或系统快捷键。" rect:NSMakeRect(28,68,480,23)
           size:12 weight:NSFontWeightRegular secondary:YES];
    self.reveal = [self button:@"显示本次文件" action:@selector(showFiles:) x:19 width:125];
    self.reveal.enabled = NO;
    self.settings = [self button:@"输入监控设置…" action:@selector(settings:) x:150 width:142];
    self.settings.hidden = YES;
    self.start = [self button:@"读取配置" action:@selector(start:) x:383 width:130];
    self.start.keyEquivalent = @"\r";
    [self.window center];
    [self.window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];
    if ([NSProcessInfo.processInfo.arguments containsObject:@"--read"]) [self start:nil];
}

- (void)start:(id)sender {
    if (self.busy) return;
    self.busy = YES;
    self.start.enabled = self.reveal.enabled = NO;
    self.settings.hidden = YES;
    self.status.stringValue = @"正在查找 HS87T";
    self.detail.stringValue = @"请保持有线连接，并暂停打字几秒钟。";
    [self.spinner startAnimation:nil];
    Reader *reader = [Reader new];
    reader.progress = ^(NSString *label) {
        dispatch_async(dispatch_get_main_queue(), ^{ self.status.stringValue = label; });
    };
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        [reader run];
        dispatch_async(dispatch_get_main_queue(), ^{
            [self.spinner stopAnimation:nil];
            self.latest = reader.directory;
            self.reveal.enabled = self.latest != nil;
            self.status.stringValue = reader.complete ? @"7 个区段均已通过双读校验" :
                reader.needsPermission ? @"需要允许访问键盘" : @"本次读取未完成";
            self.detail.stringValue = reader.message;
            self.settings.hidden = !reader.needsPermission;
            self.start.title = @"重新读取";
            self.busy = NO;
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW, reader.complete ? 0 : 3 * NSEC_PER_SEC),
                           dispatch_get_main_queue(), ^{ self.start.enabled = YES; });
        });
    });
}

- (void)showFiles:(id)sender {
    if (self.latest) [NSWorkspace.sharedWorkspace openURL:self.latest];
}

- (void)settings:(id)sender {
    if (IOHIDCheckAccess(kIOHIDRequestTypeListenEvent) == kIOHIDAccessTypeUnknown)
        IOHIDRequestAccess(kIOHIDRequestTypeListenEvent);
    else [NSWorkspace.sharedWorkspace openURL:[NSURL URLWithString:@"x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent"]];
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender { return YES; }
@end

int main(void) {
    @autoreleasepool {
        umask(0077);
        NSApplication *app = NSApplication.sharedApplication;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        Controller * __attribute__((objc_precise_lifetime)) controller = [Controller new];
        app.delegate = controller;
        [app run];
    }
    return 0;
}
