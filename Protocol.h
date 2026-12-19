#pragma once
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>

enum { REPORT_LEN = 64, MAX_BLOCKS = 49, REGION_COUNT = 7 };
typedef struct {
    uint8_t cmd, blocks;
    const char *name;
} Region;
extern const Region regions[REGION_COUNT];

typedef struct {
    void *ctx;
    uint32_t (*send)(void *, const uint8_t *);
    uint32_t (*receive)(void *, uint8_t *, size_t *);
    void (*wait)(unsigned);
} Transport;

typedef struct {
    unsigned region, pass, block;
    const char *stage, *error;
    uint32_t io, sum, deviceSum;
    size_t length;
    uint8_t ack[4];
} Trace;

typedef bool (*SaveRegion)(void *ctx, unsigned region, const uint8_t *bytes, uint32_t sum);

// The sole operation. Only delivers a region after two independent verified reads.
bool readHS87T(Transport link, Trace *trace, SaveRegion save, void *saveContext);
