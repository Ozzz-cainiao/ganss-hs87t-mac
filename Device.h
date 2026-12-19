#pragma once
#import <Foundation/Foundation.h>
#import <IOKit/hid/IOHIDManager.h>
#include "Protocol.h"

// The manager owns the unique matching device for the duration of this call.
BOOL HSFindDevice(void (^use)(IOHIDDeviceRef), NSString **error);
Transport HSFeatureLink(IOHIDDeviceRef device);
BOOL HSPrivateFile(NSData *data, NSURL *url);
