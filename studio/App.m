#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <IOKit/hidsystem/IOHIDLib.h>
#import "Hardware.h"
#include <sys/stat.h>

@interface Studio : NSObject<NSApplicationDelegate,NSWindowDelegate,WKScriptMessageHandler,WKNavigationDelegate,WKUIDelegate>
@property NSWindow *window;
@property WKWebView *web;
@property NSData *base;
@property BOOL busy;
@property NSURL *page;
@end

@implementation Studio
- (void)send:(NSDictionary *)message {
    NSData *data=[NSJSONSerialization dataWithJSONObject:message options:0 error:NULL];
    if (!data) return;
    NSString *json=[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    [self.web evaluateJavaScript:[NSString stringWithFormat:@"window.receive(%@)",json] completionHandler:nil];
}
- (void)error:(NSString *)message { [self send:@{@"type":@"error",@"message":message}]; }
- (void)progress:(NSString *)text { [self send:@{@"type":@"progress",@"message":text}]; }
- (void)run:(NSData *)target {
    if (self.busy) return;
    self.busy=YES;
    NSData *base=self.base;
    [self progress:target?@"正在双读校验并保存写入前备份…":@"正在读取 7 个区段，每段核对两次…"];
    id assertion=[NSProcessInfo.processInfo beginActivityWithOptions:NSActivityUserInitiated|NSActivityIdleSystemSleepDisabled
            reason:@"HS87T USB configuration"];
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),^{
        NSDictionary *res=operate(base,target,^(NSString *text){
            dispatch_async(dispatch_get_main_queue(),^{ [self progress:text]; });
        });
        dispatch_async(dispatch_get_main_queue(),^{
            [NSProcessInfo.processInfo endActivity:assertion];
            Snapshot done;
            NSDictionary *message=res;
            if ([res[@"type"] isEqual:@"capture"] && unpack(res[@"bytes"],&done)) {
                self.base=[NSData dataWithBytes:&done length:sizeof(done)];
                Snapshot first;
                if (loadCapture(original(),&first)) {
                    NSMutableDictionary *withOriginal=res.mutableCopy;
                    withOriginal[@"original"]=pack(&first);
                    message=withOriginal;
                }
            } else self.base=nil;
            self.busy=NO;
            [self send:message];
        });
    });
}

- (void)apply:(id)bytes {
    Snapshot draft;
    if (!self.base || !unpack(bytes,&draft)) { [self error:@"请先读取这把键盘。"]; return; }
    const Snapshot *base=self.base.bytes;
    if (!validEdit(base,&draft)) { [self error:@"变更包含受保护的槽位、未知动作或无效宏。未写入，请检查草稿。"]; return; }
    unsigned mask=changes(base,&draft);
    if (!mask) { [self send:@{@"type":@"notice",@"message":@"配置一致，无需写入。"}]; return; }
    NSMutableArray *details=[NSMutableArray array];
    for (unsigned i=1;i<TOTAL;i++) if (mask & (1u<<i)) {
        NSString *title=sectionNames(1u<<i).firstObject;
        if (i==MAIN || i==FN || i==COLORS) {
            unsigned n=0;
            for (int k=1;k<143;k++) if (memcmp(base->bytes[i]+4*k,draft.bytes[i]+4*k,4)) n++;
            title=[NSString stringWithFormat:@"%@（%u 键）",title,n];
        }
        [details addObject:title];
    }
    NSMutableString *note=[NSMutableString stringWithFormat:@"本次只更新%@。",[details componentsJoinedByString:@"、"]];
    if ((mask & (1u<<MAIN)) && !memcmp(draft.bytes[MAIN]+20,"\x02\x01\x50\x00\x02\x01\x4f\x00",8))
        [note appendString:@"\nF4 发送 ⌃←，F5 发送 ⌃→。"];
    if (mask & ~(1u<<MAIN)) [note appendString:@"\n扩展区写入仍在适配中，尚未逐项实机验证。"];
    [note appendString:@"\n\n先在本机备份，再写入并逐字节回读。写入会改变板载设置，异常断线可能需要恢复。请暂停打字，不要拔线。"];
    NSData *target=[NSData dataWithBytes:&draft length:sizeof(draft)];
    NSAlert *alert=[NSAlert new];
    alert.messageText=@"写入这把 HS87T？";
    alert.informativeText=note;
    [alert addButtonWithTitle:@"取消"];
    [alert addButtonWithTitle:@"写入键盘"];
    [alert beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) {
        if (result==NSAlertSecondButtonReturn) [self run:target];
        else [self send:@{@"type":@"notice",@"message":@"已取消，草稿保留。"}];
    }];
}

- (void)permit {
    IOHIDAccessType access=IOHIDCheckAccess(kIOHIDRequestTypeListenEvent);
    if (access==kIOHIDAccessTypeGranted) { [self run:nil]; return; }
    if (access==kIOHIDAccessTypeUnknown) IOHIDRequestAccess(kIOHIDRequestTypeListenEvent);
    else [NSWorkspace.sharedWorkspace openURL:[NSURL URLWithString:@"x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent"]];
    [self send:@{@"type":@"notice",@"message":@"请在系统设置的输入监控中允许 HS87T Studio，退出后再打开。"}];
}

- (void)boot {
    // Local previews never satisfy apply:'s requirement for a live baseline.
    self.base=nil;
    Snapshot orig={0},cached={0};
    BOOL have=loadCapture(original(),&orig);
    NSMutableDictionary *msg=[@{@"type":@"boot",@"permitted":@(IOHIDCheckAccess(kIOHIDRequestTypeListenEvent)==kIOHIDAccessTypeGranted)} mutableCopy];
    if (have) msg[@"original"]=pack(&orig);
    NSURL *sessions=[support() URLByAppendingPathComponent:@"Sessions" isDirectory:YES];
    NSArray *names=[NSFileManager.defaultManager contentsOfDirectoryAtPath:sessions.path error:NULL];
    for (NSString *name in [names sortedArrayUsingSelector:@selector(compare:)].reverseObjectEnumerator) {
        if ([name rangeOfString:@"^[0-9]{8}-[0-9]{6}-[A-F0-9]{8}$" options:NSRegularExpressionSearch].location==NSNotFound) continue;
        NSURL *dir=[sessions URLByAppendingPathComponent:name isDirectory:YES];
        NSData *data=[NSData dataWithContentsOfURL:[dir URLByAppendingPathComponent:@"result.json"]];
        id log=data?[NSJSONSerialization JSONObjectWithData:data options:0 error:NULL]:nil;
        if (![log isKindOfClass:NSDictionary.class] || ![log[@"ok"] isEqual:@YES]) continue;
        BOOL written=[log[@"verified"] isEqual:@YES];
        if (![log[@"phase"] isEqual:(written?@"verified":@"read")]) continue;
        if (!loadCapture([dir URLByAppendingPathComponent:written?@"after":@"before"],&cached)) continue;
        msg[@"cached"]=pack(&cached);
        msg[@"session"]=name;
        break;
    }
    NSData *profiles=[NSData dataWithContentsOfURL:[support() URLByAppendingPathComponent:@"profiles.json"]];
    if (profiles && profiles.length<=8*1024*1024) {
        id state=[NSJSONSerialization JSONObjectWithData:profiles options:0 error:NULL];
        if ([state isKindOfClass:NSDictionary.class]) msg[@"state"]=state;
    }
    [self send:msg];
}

- (void)filePanel:(NSDictionary *)body {
    if ([body[@"cmd"] isEqual:@"export"]) {
        id obj=body[@"value"];
        if (![obj isKindOfClass:NSDictionary.class]) return;
        NSData *bytes=[NSJSONSerialization dataWithJSONObject:obj options:NSJSONWritingPrettyPrinted error:NULL];
        NSSavePanel *panel=NSSavePanel.savePanel;
        panel.nameFieldStringValue=@"HS87T.json";
        [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse res) {
            if (res==NSModalResponseOK) {
                if (![bytes writeToURL:panel.URL options:NSDataWritingAtomic error:NULL]) [self error:@"文件导出失败。"];
                else [self send:@{@"type":@"notice",@"message":@"已导出到本机。"}];
            }
        }];
    } else {
        NSOpenPanel *panel=NSOpenPanel.openPanel;
        BOOL backup=[body[@"cmd"] isEqual:@"backup"];
        panel.canChooseDirectories=backup;
        panel.canChooseFiles=!backup;
        panel.allowsMultipleSelection=NO;
        if (backup) {
            panel.directoryURL=[support() URLByAppendingPathComponent:@"Sessions"];
            panel.message=@"选择一次读取的 before 或 after 目录。载入后只会生成草稿。";
        }
        [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse res) {
            if (res!=NSModalResponseOK) return;
            if (backup) {
                Snapshot data;
                if (loadCapture(panel.URL,&data)) [self send:@{@"type":@"backup",@"bytes":pack(&data)}];
                else [self error:@"请选择包含完整 manifest.json 的备份文件夹。"];
            } else {
                NSNumber *length=nil;
                [panel.URL getResourceValue:&length forKey:NSURLFileSizeKey error:NULL];
                if (!length || length.unsignedLongLongValue>2*1024*1024) { [self error:@"无法导入超过 2 MB 的配置。"]; return; }
                NSData *data=[NSData dataWithContentsOfURL:panel.URL];
                id obj=data?[NSJSONSerialization JSONObjectWithData:data options:0 error:NULL]:nil;
                if ([obj isKindOfClass:NSDictionary.class]) [self send:@{@"type":@"import",@"value":obj}];
                else [self error:@"不是有效的 JSON 配置文件。"];
            }
        }];
    }
}

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)m {
    if (!m.frameInfo.mainFrame || ![m.body isKindOfClass:NSDictionary.class] || ![self.web.URL.path isEqual:self.page.path]) return;
    NSDictionary *b=m.body;
    NSString *cmd=b[@"cmd"];
    if (![cmd isKindOfClass:NSString.class] || self.busy) return;
    if ([cmd isEqual:@"boot"]) [self boot];
    else if ([cmd isEqual:@"access"]) [self permit];
    else if ([cmd isEqual:@"read"]) [self run:nil];
    else if ([cmd isEqual:@"apply"]) [self apply:b[@"value"]];
    else if ([cmd isEqual:@"save"]) {
        id value=b[@"value"];
        if (![value isKindOfClass:NSDictionary.class]) return;
        NSData *data=[NSJSONSerialization dataWithJSONObject:value options:0 error:NULL];
        if (data.length>8*1024*1024 || ![data writeToURL:[support() URLByAppendingPathComponent:@"profiles.json"]
            options:NSDataWritingAtomic error:NULL]) [self error:@"本地配置保存失败，请检查空间。"];
        else [self send:@{@"type":@"saved"}];
    } else if ([cmd isEqual:@"show"]) [NSWorkspace.sharedWorkspace openURL:support()];
    else if ([cmd isEqual:@"showOriginal"]) {
        if (![NSWorkspace.sharedWorkspace openURL:original()]) [self error:@"请先成功读取一次键盘，建立初始备份。"];
    }
    else if ([@[@"export",@"import",@"backup"] containsObject:cmd]) [self filePanel:b];
}
- (void)webView:(WKWebView *)web decidePolicyForNavigationAction:(WKNavigationAction *)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))handler {
    NSURL *url=action.request.URL;
    handler(url.isFileURL && [url.path isEqual:self.page.path] ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView *)web runJavaScriptConfirmPanelWithMessage:(NSString *)text initiatedByFrame:(WKFrameInfo *)frame
   completionHandler:(void (^)(BOOL))handler {
    NSAlert *alert=[NSAlert new]; alert.messageText=text;
    [alert addButtonWithTitle:@"继续"]; [alert addButtonWithTitle:@"取消"];
    [alert beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse res){ handler(res==NSAlertFirstButtonReturn); }];
}
- (void)applicationDidFinishLaunching:(NSNotification *)note {
    [NSFileManager.defaultManager createDirectoryAtURL:support() withIntermediateDirectories:YES
                                attributes:@{NSFilePosixPermissions:@0700} error:NULL];
    NSMenu *bar=[NSMenu new];
    NSMenuItem *app=[bar addItemWithTitle:@"" action:nil keyEquivalent:@""];
    NSMenu *menu=[NSMenu new];
    [menu addItemWithTitle:@"隐藏 HS87T Studio" action:@selector(hide:) keyEquivalent:@"h"];
    [menu addItemWithTitle:@"退出 HS87T Studio" action:@selector(terminate:) keyEquivalent:@"q"];
    app.submenu=menu;
    NSMenuItem *edit=[bar addItemWithTitle:@"编辑" action:nil keyEquivalent:@""];
    NSMenu *em=[[NSMenu alloc] initWithTitle:@"编辑"];
    [em addItemWithTitle:@"撤销" action:@selector(undo:) keyEquivalent:@"z"];
    [em addItemWithTitle:@"剪切" action:@selector(cut:) keyEquivalent:@"x"];
    [em addItemWithTitle:@"复制" action:@selector(copy:) keyEquivalent:@"c"];
    [em addItemWithTitle:@"粘贴" action:@selector(paste:) keyEquivalent:@"v"];
    [em addItemWithTitle:@"全选" action:@selector(selectAll:) keyEquivalent:@"a"];
    edit.submenu=em;
    NSApp.mainMenu=bar;
    NSRect screen=NSScreen.mainScreen.visibleFrame;
    self.window=[[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,MIN(1170,screen.size.width-44),MIN(782,screen.size.height-65))
        styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskMiniaturizable|NSWindowStyleMaskResizable
        backing:NSBackingStoreBuffered defer:NO];
    self.window.title=@"HS87T Studio";
    self.window.minSize=NSMakeSize(930,640);
    self.window.releasedWhenClosed=NO;
    self.window.delegate=self;
    WKWebViewConfiguration *config=[WKWebViewConfiguration new];
    config.websiteDataStore=WKWebsiteDataStore.nonPersistentDataStore;
    [config.userContentController addScriptMessageHandler:self name:@"studio"];
    self.web=[[WKWebView alloc] initWithFrame:self.window.contentView.bounds configuration:config];
    self.web.navigationDelegate=self;
    self.web.UIDelegate=self;
    self.window.contentView=self.web;
    NSURL *ui=[NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:@"ui"];
    self.page=[ui URLByAppendingPathComponent:@"index.html"];
    [self.web loadFileURL:self.page allowingReadAccessToURL:ui];
    [self.window center];
    [self.window makeKeyAndOrderFront:nil]; [NSApp activateIgnoringOtherApps:YES];
}
- (BOOL)windowShouldClose:(NSWindow *)sender { if (self.busy) NSBeep(); return !self.busy; }
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)app {
    if (self.busy) { NSBeep(); return NSTerminateCancel; }
    return NSTerminateNow;
}
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)app { return YES; }
@end
int main(void) {
    @autoreleasepool {
        umask(0077);
        NSApplication *app=NSApplication.sharedApplication;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        Studio * __attribute__((objc_precise_lifetime)) owner=[Studio new];
        app.delegate=owner;
        [app run];
    }
    return 0;
}
