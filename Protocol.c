// HS87T AA V1.22. Session order informed by nmb0725/ganss-gm108-remap
// (see GM108-LICENSE.txt). No raw command interface, output reports or write mode.
#include "Session.h"
#include <stdlib.h>
#include <string.h>

// The on-wire field is the last block index. Do not cross into another region.
const Region regions[REGION_COUNT] = {
    {0x05, 2, "identity"}, {0x10, 10, "keymap"},
    {0x12, 1, "params-12"}, {0x16, 1, "params-16"},
    {0x22, 9, "extra-22"}, {0x26, 9, "extra-26"}, {0x14, 49, "macros"}
};

static bool fail(Trace *t, const char *error) {
    t->error = error;
    return false;
}

static bool sendPacket(Transport d, Trace *t, const uint8_t *packet) {
    t->io = d.send(d.ctx, packet);
    if (t->io) return fail(t, "send");
    d.wait(20);
    return true;
}

static bool receivePacket(Transport d, Trace *t, uint8_t *packet) {
    t->length = REPORT_LEN;
    t->io = d.receive(d.ctx, packet, &t->length);
    if (t->io) return fail(t, "receive");
    if (t->length != REPORT_LEN) return fail(t, "length");
    d.wait(20);
    return true;
}

static bool confirm(Transport d, Trace *t, const char *stage, uint8_t command) {
    t->stage = stage;
    if (command != 0x18 && command != 0xab && command != 0x02) return fail(t, "command");
    const uint8_t request[REPORT_LEN] = {4, command};
    uint8_t reply[REPORT_LEN] = {0};
    if (!sendPacket(d, t, request) || !receivePacket(d, t, reply)) return false;
    if (reply[0] != 4 || reply[1] != command || reply[3] != 1) {
        if (reply[0] == 4 && reply[1] == command) memcpy(t->ack, reply, sizeof(t->ack));
        return fail(t, "ack");
    }
    if (command == 2) {
        t->deviceSum = reply[4] | (uint32_t)reply[5] << 8 |
                     (uint32_t)reply[6] << 16 | (uint32_t)reply[7] << 24;
    }
    return true;
}

bool hsBeginWrite(Transport d, Trace *t) {
    if (!confirm(d, t, "begin", 0xab)) return false;
    t->stage = "session";
    uint8_t token[REPORT_LEN] = {0};
    // A session payload, never a command, even if the device has timed out.
    arc4random_buf(token + 1, sizeof(token) - 1);
    if (!sendPacket(d, t, token) || !confirm(d, t, "ready", 2)) return false;
    return true;
}

bool hsCheckSum(Transport d, Trace *t) {
    if (!confirm(d, t, "checksum", 2)) return false;
    if (t->sum != t->deviceSum) return fail(t, "checksum");
    return true;
}

static bool readOnce(Transport d, Trace *t, uint8_t *data) {
    Region r = regions[t->region];
    // AA V1.22 accepts read headers directly. 04 AB masks the scan interrupt
    // (0x3bf2 -> 0x518a). Only the write completion path restores it.
    // This also applies to verification reads immediately after a write.
    t->stage = "header";
    const uint8_t header[REPORT_LEN] = {4, r.cmd, [8] = r.blocks - 1};
    if (!sendPacket(d, t, header)) return false;
    t->stage = "data";
    t->sum = t->deviceSum = 0;
    for (unsigned i = 0; i < r.blocks; i++) {
        t->block = i + 1;
        uint8_t *p = data + i * REPORT_LEN;
        if (!receivePacket(d, t, p)) return false;
        if (!i && !memcmp(p, header, REPORT_LEN)) return fail(t, "echo");
        for (size_t j = 0; j < REPORT_LEN; j++) t->sum += p[j];
    }
    if (!hsCheckSum(d, t)) return false;
    if (r.cmd == 5) {
        const uint8_t id[] = {0xac, 0x05, 0x56, 0x02, 0x22, 0x01};
        if (memcmp(data + 4, id, sizeof(id))) return fail(t, "identity");
    }
    return true;
}

bool readHS87T(Transport link, Trace *t, SaveRegion save, void *ctx) {
    *t = (Trace){0};
    if (!confirm(link, t, "heartbeat", 0x18)) return false;
    uint8_t first[MAX_BLOCKS * REPORT_LEN], second[sizeof(first)];
    for (unsigned i = 0; i < REGION_COUNT; ++i) {
        *t = (Trace){.region=i, .pass=1};
        if (!readOnce(link, t, first)) return false;
        *t = (Trace){.region=i, .pass=2};
        if (!readOnce(link, t, second)) return false;
        if (memcmp(first, second, regions[i].blocks * REPORT_LEN)) return fail(t, "different");
        t->stage = "save";
        if (!save(ctx, i, first, t->sum)) return fail(t, "save");
    }
    t->stage = "complete";
    return true;
}
