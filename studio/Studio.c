// Fixed HS87T V1.22 transactions. Only linked into the Studio app.
#include "Studio.h"
#include "../Session.h"
#include <string.h>

_Static_assert((int)TOTAL == (int)REGION_COUNT, "region order");
// The active primary map is 576 bytes. The last read block must stay untouched.
static const struct { uint8_t cmd, blocks, read; } sections[] = {
    [INFO]={0,0,5}, [MAIN]={0x11,9,0x10}, [LIGHT]={0x13,1,0x12},
    [OPTIONS]={0x17,1,0x16}, [COLORS]={0x23,9,0x22},
    [FN]={0x27,9,0x26}, [MACROS]={0x15,49,0x14}
};
size_t regionSize(unsigned i) { return i<TOTAL ? regions[i].blocks * REPORT_LEN : 0; }

unsigned changes(const Snapshot *a, const Snapshot *b) {
    unsigned mask=0;
    for (unsigned i=0;i<TOTAL;i++)
        if (memcmp(a->bytes[i],b->bytes[i],regionSize(i))) mask |= 1U<<i;
    return mask;
}

static bool knownSlot(int k) {
    return (k>=1 && k<=13) || (k>=19 && k<=31) || (k>=37 && k<=49) ||
           (k>=55 && k<=67) || (k>=73 && k<=85) || (k>=91 && k<=103) ||
           k==112 || k==113 || (k>=115 && k<=121);
}
static uint32_t word(const uint8_t *p) {
    return p[0] | (uint32_t)p[1]<<8 | (uint32_t)p[2]<<16 | (uint32_t)p[3]<<24;
}
static bool keyCode(unsigned c) { return (c>=4 && c<=0x73) || (c>=0xe0 && c<=0xe7); }
static bool button(unsigned c) { return c==1 || c==2 || c==4 || c==8 || c==16; }

static bool validEntry(const uint8_t *p) {
    switch (p[0]) {
        case 0: return !word(p);
        case 1: return !p[3] && ((p[1]==1 && button(p[2])) || (p[1]==3 && (p[2]==1 || p[2]==255)));
        case 2: return !p[3] && (p[1] || p[2]) && (!p[2] || (p[2]>=4 && p[2]<=0x73));
        case 3: return !p[3] && !p[2] && p[1]>=0x30;
        case 4: return !p[2] && !p[3] && (p[1]==1 || p[1]==2 || p[1]==4);
        case 5: return p[1]==3 && !p[2] && !p[3];
        case 6: return p[1]<100 && p[2]<=2 && (p[2]==1 ? p[3]>0 : p[3]==0);
        case 7: return keyCode(p[1]) && keyCode(p[2]) && (!p[3] || keyCode(p[3]));
        default: return false;
    }
}

static bool validLibrary(const uint8_t *m) {
    // All offsets are relative to 0x95c0. Every event has an explicit delay word.
    unsigned cursor=400;
    const unsigned limit=49*64-2;
    if (m[limit]!=0xaa || m[limit+1]!=0x55) return false;
    for (unsigned slot=0;slot<100;slot++) {
        uint32_t off=word(m+slot*4);
        if (!off) continue;
        if (off!=cursor || off>limit-8 || word(m+off+4)) return false;
        uint32_t n=word(m+off);
        if (!n || (n&1) || n>(limit-off-8)/4) return false;
        cursor+=8;
        bool pressed[512]={0};
        unsigned held=0;
        for (unsigned j=0;j<n;j+=2,cursor+=8) {
            const uint8_t *p=m+cursor;
            unsigned type=p[3], code=p[2];
            if (p[0] || p[1] || word(p+4)<0x50000000u || word(p+4)>0x5000ea60u) return false;
            if (type==0x20 && (code==1 || code==255)) continue;
            bool key=type==0xb0 || type==0x30, mouse=type==0x90 || type==0x10;
            if (!((key && keyCode(code)) || (mouse && button(code)))) return false;
            unsigned id=code+(mouse?256:0);
            bool down=!!(type&0x80);
            if (down==pressed[id]) return false;
            pressed[id]=down;
            if (down) held++; else held--;
        }
        if (held) return false;
    }
    for (;cursor<limit;cursor++) if (m[cursor]) return false;
    return true;
}

static bool validMap(const uint8_t *from, const uint8_t *to, bool colors) {
    bool empty=true;
    for (unsigned k=0;k<143;k++) {
        const uint8_t *p=to+4*k;
        if (word(p)) empty=false;
        if (!memcmp(from+4*k,p,4)) continue;
        if (!knownSlot(k)) return false;
        if (colors) {
            if (word(p) && p[0]!=k) return false;
        } else if (k==96 || !validEntry(p)) return false;
    }
    return word(to+572)==0x55aa0000u || (empty && !word(to+572)) ||
           (colors && !word(to+572));
}

bool validEdit(const Snapshot *a,const Snapshot *b) {
    if (!a || !b || memcmp(a->bytes[INFO]+4,"\xac\x05\x56\x02\x22\x01",6)) return false;
    unsigned mask=changes(a,b);
    if (mask & 1) return false;
    for (unsigned i=1;i<TOTAL;i++) {
        if (!(mask & (1u<<i))) continue;
        const uint8_t *from=a->bytes[i], *to=b->bytes[i];
        if (sections[i].read!=regions[i].cmd || sections[i].blocks>regions[i].blocks) return false;
        size_t end=sections[i].blocks*REPORT_LEN;
        if (memcmp(from+end,to+end,regionSize(i)-end)) return false;
        switch (i) {
            case MAIN: case FN: case COLORS:
                if (!validMap(from,to,i==COLORS)) return false;
                break;
            case LIGHT:
                for (unsigned j=0;j<64;j++) {
                    if (to[j]==from[j]) continue;
                    if ((j==0 && (to[j]<=19 || to[j]==128)) || (j>=1 && j<=3) ||
                        (j==8 && to[j]<=1) || ((j==9 || j==10) && to[j]<=16)) continue;
                    return false;
                }
                break;
            case OPTIONS:
                for (unsigned j=0;j<64;j++)
                    if (to[j]!=from[j] && !(j==5 && to[j]<=1)) return false;
                break;
            case MACROS:
                if (!validLibrary(to)) return false;
                break;
            default: return false;
        }
    }
    if (mask & ((1u<<MAIN)|(1u<<FN)|(1u<<MACROS))) {
        for (int layer=MAIN;layer<=FN;layer+=FN-MAIN) {
            for (int k=1;k<143;k++) {
                const uint8_t *p=b->bytes[layer]+k*4;
                if (p[0]==6 && (p[1]>=100 || !word(b->bytes[MACROS]+p[1]*4) ||
                                !validLibrary(b->bytes[MACROS]))) return false;
            }
        }
    }
    return true;
}

static bool collect(void *ctx,unsigned i,const uint8_t *bytes,uint32_t sum) {
    (void)sum;
    Snapshot *s=ctx;
    memcpy(s->bytes[i],bytes,regionSize(i));
    return true;
}
static bool stop(Result *r,const char *error) { r->trace.error=error; return false; }

// Header acceptance invalidates the segment's marker. Do not retry or send
// anything further on a bad echo, failed transfer or checksum mismatch.
static bool writeSection(Transport d, unsigned i, const Snapshot *target, Result *r) {
    Trace *t=&r->trace;
    *t=(Trace){.region=i};
    const uint8_t *data=target->bytes[i];
    const uint8_t header[REPORT_LEN]={4, sections[i].cmd, [8]=sections[i].blocks};
    uint8_t ack[REPORT_LEN]={0};
    if (!hsBeginWrite(d,t)) return false;
    t->stage="header";
    r->attempted |= 1u<<i;
    t->io=d.send(d.ctx,header);
    if (t->io) return stop(r,"send");
    d.wait(30);
    t->length=REPORT_LEN;
    t->io=d.receive(d.ctx,ack,&t->length);
    if (t->io) return stop(r,"receive");
    if (t->length!=REPORT_LEN || ack[0]!=4 || ack[1]!=header[1] || ack[3]!=1) return stop(r,"write-ack");
    d.wait(30);
    t->stage="write-data";
    t->sum=t->deviceSum=0;
    for (unsigned k=0;k<sections[i].blocks;k++) {
        const uint8_t *packet=data+REPORT_LEN*k;
        t->block=k+1;
        t->io=d.send(d.ctx,packet);
        if (t->io) return stop(r,"send");
        for (size_t j=0;j<REPORT_LEN;j++) t->sum+=packet[j];
        d.wait(30);
    }
    if (!hsCheckSum(d,t)) return false;
    r->accepted |= 1u<<i;
    return true;
}

bool transact(Transport d, Plan plan, Result *r) {
    *r=(Result){.phase="preflight",.trace={.stage="validation"}};
    if (!plan.save || (plan.target && !validEdit(plan.baseline,plan.target))) return stop(r,"invalid");
    Snapshot before={0},after={0};
    if (!readHS87T(d,&r->trace,collect,&before)) return false;
    r->phase="backup";
    if (!plan.save(plan.ctx,&before,false)) return stop(r,"backup");
    if (!plan.target) { r->phase="read"; return true; }
    if (changes(&before,plan.baseline)) return stop(r,"stale");
    unsigned mask=changes(&before,plan.target);
    if (!mask) { r->phase="unchanged"; return true; }
    // A changed macro library must remain usable by existing bindings until
    // they are removed. A second transaction is required for slot deletion.
    if (mask & (1u<<MACROS)) {
        for (int layer=MAIN;layer<=FN;layer+=FN-MAIN)
            for (int k=1;k<143;k++) {
                const uint8_t *p=before.bytes[layer]+k*4;
                if (p[0]==6 && (p[1]>=100 || !word(plan.target->bytes[MACROS]+p[1]*4)))
                    return stop(r,"unbind-first");
            }
    }
    const unsigned order[]={MACROS,FN,MAIN,COLORS,LIGHT,OPTIONS};
    r->phase="write";
    for (unsigned j=0;j<sizeof(order)/sizeof(*order);j++) {
        unsigned i=order[j];
        if ((mask & (1u<<i)) && !writeSection(d,i,plan.target,r)) return false;
    }
    d.wait(120);
    r->phase="readback";
    if (!readHS87T(d,&r->trace,collect,&after)) return false;
    bool saved=plan.save(plan.ctx,&after,true);
    if (changes(&after,plan.target)) return stop(r,"changed-region");
    r->verified=true;
    if (!saved) return stop(r,"post-save");
    r->phase="verified";
    return true;
}
