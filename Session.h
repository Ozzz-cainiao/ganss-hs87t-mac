#pragma once
#include "Protocol.h"
// Shared control frames. No user-supplied command or arbitrary data argument.
// Only use immediately before a write. 04 AB suspends the key scanner.
bool hsBeginWrite(Transport d, Trace *trace);
bool hsCheckSum(Transport d, Trace *trace);
