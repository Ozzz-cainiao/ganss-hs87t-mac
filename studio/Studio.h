#pragma once
#include "../Protocol.h"
enum { INFO, MAIN, LIGHT, OPTIONS, COLORS, FN, MACROS, TOTAL };
typedef struct { uint8_t bytes[REGION_COUNT][MAX_BLOCKS * REPORT_LEN]; } Snapshot;
typedef struct {
    Trace trace;
    const char *phase;
    unsigned attempted, accepted;
    bool verified;
} Result;
typedef bool (*SaveSnapshot)(void *ctx, const Snapshot *snapshot, bool after);
typedef struct {
    void *ctx;
    SaveSnapshot save;
    const Snapshot *baseline, *target;
} Plan;

size_t regionSize(unsigned i);
unsigned changes(const Snapshot *a, const Snapshot *b);
bool validEdit(const Snapshot *a, const Snapshot *b);
bool transact(Transport d, Plan plan, Result *r);
