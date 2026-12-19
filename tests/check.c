#include "../Protocol.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

// Simulate just the input/output contract. No IOKit or keyboard access.
typedef enum { HB, HEADER, DATA, CHECK } State;
typedef enum { GOOD, NO_ACCESS, SHORT, BAD_ACK, WRONG_ID, BAD_SUM, SWAPPED, ECHO, REMOVED, FULL } Fault;
static const uint8_t expected[][2]={{5,2},{16,10},{18,1},{22,1},{34,9},{38,9},{20,49}};
typedef struct {
    State state;
    Fault fault;
    uint8_t request[64];
    bool pending, stopped;
    unsigned pass, saved, index;
    uint32_t sum;
} Fake;

static uint32_t send(void *ctx, const uint8_t *p) {
    Fake *d = ctx;
    assert(!d->stopped && !d->pending && d->state != DATA && d->pass < 14);
    if (d->fault == NO_ACCESS) { d->stopped=true; return 123; }
    // V1.22's 04 AB masks the key scanning interrupt. A read must never use it.
    assert(!(p[0] == 4 && p[1] == 0xab));
    uint8_t header[64] = {4};
    switch (d->state) {
        case HB: header[1] = 0x18; break;
        case CHECK: header[1] = 2; break;
        case HEADER:
            header[1] = expected[d->pass/2][0];
            header[8] = expected[d->pass/2][1]-1;
            d->state = DATA; d->sum=0; d->index=0; break;
        default: assert(false);
    }
    assert(!memcmp(p, header, 64));
    memcpy(d->request, p, 64);
    d->pending = true;
    return 0;
}
static uint32_t get(void *ctx, uint8_t *p, size_t *n) {
    Fake *d = ctx;
    assert(!d->stopped && d->pending && *n==64);
    d->pending=false;
    memcpy(p,d->request,64);
    p[3]=1;
    if (d->fault==SHORT) { d->stopped=true; *n=63; return 0; }
    if (d->fault==BAD_ACK) { d->stopped=true; p[3]=0; return 0; }
    switch (d->state) {
        case HB: d->state=HEADER; break;
        case DATA:
            if(d->fault==REMOVED && d->pass==2) { d->stopped=true; return 234; }
            if(d->fault==ECHO) { d->stopped=true; memcpy(p,d->request,64); return 0; }
            memset(p,0,64);
            if (d->pass<2 && !d->index && d->fault!=WRONG_ID)
                memcpy(p+4,"\xac\x05\x56\x02\x22\x01",6);
            p[16]=d->index;
            if(d->pass==3 && d->fault==SWAPPED) p[17]=1;
            if (d->pass==2 && d->fault==SWAPPED) p[18]=1;
            for (int j=0;j<64;j++) d->sum+=p[j];
            if (++d->index==expected[d->pass/2][1]) d->state=CHECK;
            else d->pending=true;
            break;
        case CHECK:
            memcpy(p+4,&d->sum,4);
            if (d->fault==BAD_SUM) p[4]^=1;
            if (d->fault==BAD_SUM || d->fault==WRONG_ID || (d->fault==SWAPPED && d->pass==3))
                d->stopped=true;
            d->state=HEADER; d->pass++; break;
        default: assert(false);
    }
    return 0;
}
static void waitMS(unsigned ms) { assert(ms==20); }
static bool save(void *ctx,unsigned i,const uint8_t *p,uint32_t sum) {
    Fake *d = ctx;
    assert(!d->stopped && d->saved==i && d->pass==2*(i+1) && sum==d->sum && p[16]==0);
    if (d->fault==FULL) { d->stopped=true; return false; }
    d->saved++; return true;
}
int main(void) {
    const char *errors[]={NULL,"send","length","ack","identity","checksum","different","echo","receive","save"};
    for (unsigned i=0;i<sizeof(errors)/sizeof(*errors);i++) {
        Fake d={.fault=i};
        Trace t;
        bool ok=readHS87T((Transport){&d,send,get,waitMS},&t,save,&d);
        assert(ok==(i==GOOD));
        if (ok) assert(d.pass==14 && d.saved==7 && !t.error);
        else {
            assert(d.stopped && !strcmp(t.error,errors[i]));
            assert(d.saved==((i==SWAPPED || i==REMOVED) ? 1u : 0u));
        }
    }
    puts("10 protocol tests passed");
}
