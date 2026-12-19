// Independent memory-backed HS87T USB model. Does not link IOKit.
#include "../studio/Studio.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

enum Fault { OK, DISK, STALE, BAD_HEADER, LOST_PACKET, WRONG_SUM, MUTATION, AGAIN, RESTORE, OTHER };
typedef struct {
    Snapshot memory;
    enum Fault fault;
    bool pending,token,halted,backup,writing,done,scanPaused;
    uint8_t cmd, region, left;
    unsigned pos, sum, headers, packets, reads;
} Fake;
static const uint8_t readCmd[]={5,0x10,0x12,0x16,0x22,0x26,0x14};
static const uint8_t writeCmd[]={0,0x11,0x13,0x17,0x23,0x27,0x15};
static const uint8_t sizes[]={2,10,1,1,9,9,49};
static uint32_t send(void *ctx,const uint8_t *p){
    Fake *d=ctx;
    assert(!d->halted&&!d->pending);
    if(d->token){assert(p[0]==0);d->token=false;return 0;}
    if(d->writing&&d->left){
        if(d->fault==LOST_PACKET&&d->pos==128){d->halted=true;return 7;}
        memcpy(d->memory.bytes[d->region]+d->pos,p,64);
        for(unsigned j=0;j<64;j++)d->sum+=p[j];
        d->pos+=64;d->packets++;
        // The final write block restores IRQ16. Read completion does not.
        if(!--d->left)d->scanPaused=false;
        return 0;
    }
    assert(p[0]==4);
    d->cmd=p[1]; d->pending=true;
    if(d->cmd==0xab){
        assert(d->backup&&!d->scanPaused&&d->reads==14);
        d->scanPaused=true;return 0;
    }
    if(d->cmd==0x18||d->cmd==2)return 0;
    for(unsigned i=0;i<7;i++){
        if(d->cmd!=readCmd[i]&&d->cmd!=writeCmd[i])continue;
        d->region=i;d->pos=d->sum=0;d->writing=d->cmd==writeCmd[i];
        if(d->writing){
            assert(i>0&&d->backup&&d->scanPaused);
            d->left=i==1?9:sizes[i];
            assert(p[8]==d->left&&p[9]==0);d->headers++;
            if(d->fault!=OTHER)assert(i==1);
            // The first header clears the active marker, even if data never arrives.
            if(i==1)memset(d->memory.bytes[1]+572,0,4);
        }else{
            assert(!d->scanPaused&&p[8]==sizes[i]-1);d->left=sizes[i];d->reads++;
        }
        return 0;
    }
    assert(!"command outside whitelist");return 1;
}
static uint32_t get(void *ctx,uint8_t *p,size_t *len){
    Fake *d=ctx;assert(!d->halted&&d->pending&&*len==64);d->pending=false;
    memset(p,0,64);p[0]=4;p[1]=d->cmd;p[3]=1;
    if(!d->writing&&d->left){
        memcpy(p,d->memory.bytes[d->region]+d->pos,64);
        for(unsigned j=0;j<64;j++)d->sum+=p[j];
        d->pos+=64;d->pending=--d->left>0;
    }else if(d->cmd==0xab){d->token=true;}
    else if(d->cmd==2){
        if(d->writing&&d->fault==WRONG_SUM){d->sum++;d->halted=true;}
        if(d->writing&&d->fault==MUTATION)d->memory.bytes[2][8]^=1;
        memcpy(p+4,&d->sum,4);d->sum=0;d->writing=false;
    }else if(d->writing&&d->fault==BAD_HEADER){p[3]=0;d->halted=true;}
    return 0;
}
static void waitMS(unsigned ms){assert(ms>=20);}
static bool save(void *ctx,const Snapshot *s,bool after){
    Fake *d=ctx;assert(!changes(s,&d->memory));
    if(!after){assert(!d->headers);if(d->fault==DISK)return false;d->backup=true;}
    else d->done=true;
    return true;
}
static void base(Snapshot *s){
    memcpy(s->bytes[0]+4,"\xac\x05\x56\x02\x22\x01",6);
    s->bytes[1][638]=s->bytes[6][3134]=0xaa;
    s->bytes[1][639]=s->bytes[6][3135]=0x55;
}
static void remap(Snapshot *s){
    memcpy(s->bytes[1]+20,"\x02\x01\x50\x00\x02\x01\x4f\x00",8);
    memcpy(s->bytes[1]+574,"\xaa\x55",2);
}
int main(void){
    Snapshot a={0},b;
    base(&a);b=a;remap(&b);
    assert(changes(&a,&b)==2&&validEdit(&a,&b)&&validEdit(&b,&a));
    Fake readOnly={.memory=b};
    Result readResult;
    assert(transact((Transport){&readOnly,send,get,waitMS},(Plan){&readOnly,save,NULL,NULL},&readResult));
    assert(readOnly.reads==14&&!readOnly.scanPaused&&!readOnly.headers&&!readOnly.packets);
    for(unsigned i=0;i<=OTHER;i++){
        Fake d={.memory=a,.fault=i}; Snapshot src=a,dst=b;
        if(i==STALE)d.memory.bytes[2][2]=123;
        if(i==AGAIN)src=d.memory=b;
        if(i==RESTORE){src=d.memory=b;dst=a;}
        if(i==OTHER){
            memcpy(dst.bytes[5],b.bytes[1],576);dst.bytes[3][5]=1;dst.bytes[2][0]=11;
            memcpy(dst.bytes[4]+20,"\x05\x12\x34\x56",4);
            memcpy(dst.bytes[4]+574,"\xaa\x55",2);
            uint8_t *m=dst.bytes[6];m[0]=0x90;m[1]=1;m[400]=4;
            memcpy(m+408,(uint8_t[]){0,0,4,0xb0,50,0,0,0x50,0,0,4,0x30,0,0,0,0x50},16);
            memcpy(dst.bytes[1]+4,(uint8_t[]){6,0,0,0},4);
        }
        Result r;bool ok=transact((Transport){&d,send,get,waitMS},(Plan){&d,save,&src,&dst},&r);
        if(!d.headers||!d.left)assert(!d.scanPaused);
        if(i==OK||i==RESTORE||i==OTHER){
            assert(ok&&r.verified&&d.done&&!changes(&d.memory,&dst));
            assert(d.headers==(i==OTHER?6:1)&&d.packets==(i==OTHER?78:9)&&d.reads==28);
        }else if(i==AGAIN){assert(ok&&!d.headers&&!r.attempted);}
        else{
            assert(!ok&&!r.verified);
            if(i==DISK||i==STALE)assert(!d.headers&&!r.attempted);
            if(i==WRONG_SUM||i==BAD_HEADER||i==LOST_PACKET)assert(d.halted&&d.headers==1);
            if(i==MUTATION)assert(!strcmp(r.trace.error,"changed-region"));
        }
    }
    for(unsigned i=576;i<640;i++){Snapshot tmp=b;tmp.bytes[1][i]^=1;assert(!validEdit(&a,&tmp));}
    b=a;b.bytes[0][0]=1;assert(!validEdit(&a,&b));
    b=a;remap(&b);b.bytes[1][96*4]=2;assert(!validEdit(&a,&b));
    b=a;b.bytes[2][12]=1;assert(!validEdit(&a,&b));
    b=a;b.bytes[6][4]=0xff;assert(!validEdit(&a,&b));
    b=a;b.bytes[3][2]=1;assert(!validEdit(&a,&b));
    puts("Studio USB model: write, rollback, six sections, no-op, failures, and bounds passed");
}
