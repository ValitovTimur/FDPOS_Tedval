/* Exercise the image's SETUP dispatcher and the stock multi-packet EP0 state
 * machine. Only the bus/FIFO, controller bring-up and clock are modeled. */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name));
const base = 0x40000000, front = 0x41fb8fe8, frozen = 0x43800000;
const bytes = 1022 * 600 * 2, chunk = 4096;
const inInterface = request => ({requestType:"vendor",recipient:"interface",request,value:0,index:0});
const standard = (request,value=0,index=0) => ({requestType:"standard",recipient:"device",request,value,index});
let cached;
function imageAndCpu() {
    if (cached) return cached;
    const context = vm.createContext({});
    const html = read("local/simulator/FDPOS_Tedval.html").toString();
    function load(first,last) {
        const a = html.indexOf(first), b = html.indexOf(last,a);
        assert.ok(a >= 0 && b > a, "Missing simulator decoder");
        vm.runInContext(html.slice(a,b+last.length),context);
    }
    for (const name of ["ArmCore","DisplayCPU"])
        load("class "+name+" ","globalThis."+name+"="+name+";");
    load("DisplayCPU.prototype.vector=function(w)","default:return false;}};");
    const nm = path.join(root,"local/tools/arm-gnu-15.2.rel1/bin/arm-none-eabi-nm.exe");
    const listing = execFileSync(nm,["-n",path.join(root,"build/math/math.elf")],{encoding:"utf8"});
    const symbols = new Map();
    for (const m of listing.matchAll(/^([\da-f]+)\s+\w\s+(\S+)$/gmi))
        symbols.set(m[2],parseInt(m[1],16));
    const {modName} = JSON.parse(read("firmware.json"));
    const iso = read("build/math/"+modName+".iso");
    assert.equal(iso.toString("ascii",0x51004,0x5100c),"eGON.EXE");
    cached={Cpu:context.DisplayCPU, image:iso.subarray(0x51020,0xe6800), symbols};
    return cached;
}

// Hardware behavior of the indexed bulk TX registers used by the SDK.
// Software in the ISO still sets the max packet, fills the FIFO, commits each
// packet and handles the real interrupt at 0x4006b290 after the host consumes it.
class BulkInEndpoint {
    constructor(cpu) {
        this.registers=new Map();
        this.txInterrupts=0;
        this.packet=null;
        const read=cpu.read.bind(cpu), write=cpu.write.bind(cpu);
        const indexed=address=>address>=0x01c19080 && address<=0x01c19096 &&
            read(0x01c19042,1)===1;
        cpu.read=(address,size=4)=>{
            if (address===0x01c19044) return this.txInterrupts;
            if (indexed(address)) return this.registers.get(address)||0;
            return read(address,size);
        };
        cpu.write=(address,value,size=4)=>{
            if (address===0x01c19044) { this.txInterrupts&=~value; return; }
            if (!indexed(address)) { write(address,value,size); return; }
            if (address===0x01c19082 && size>=1) {
                if (value&8) {
                    this.packet=null;
                    value&=~3;
                }
                // FLUSHFIFO and CLRDATATOG complete within this bus cycle.
                value&=~0x48;
            }
            this.registers.set(address,value);
        };
    }
    get maxPacket() { return this.registers.get(0x01c19080)&0x7ff; }
    writePacket(data) {
        assert.ok(!this.packet,"Bulk FIFO already contains a packet");
        assert.ok(data.length>0 && data.length<=this.maxPacket,"Packet exceeds configured EP1 maximum");
        this.packet=Buffer.from(data);
    }
    receivePacket() {
        const csr=this.registers.get(0x01c19082);
        assert.ok(this.packet && (csr&1),"No committed packet on EP1 IN");
        this.registers.set(0x01c19082,csr&~3);
        this.txInterrupts|=2;
        const packet=this.packet;
        this.packet=null;
        return packet;
    }
}

class SnapshotProbe {
    constructor({pixels=new Uint8Array(bytes)}={}) {
        assert.equal(pixels.byteLength,bytes);
        const {Cpu,image,symbols} = imageAndCpu();
        this.symbols=symbols;
        const ram=new ArrayBuffer(0x4000000);
        this.memory=new Uint8Array(ram);
        this.memory.set(image);
        this.setPixels(pixels);
        const hooks=new Map();
        const cpu=this.cpu=new Cpu(new DataView(ram),hooks);
        this.bulk=new BulkInEndpoint(cpu);
        // Model PHY init/exit and the host's RESET/HS negotiation.
        hooks.set(0x4006b6a4,c=>{
            c.write(0x42e68d1f,c.r[0],1); c.r[0]=0;
        });
        hooks.set(0x4006b728,c=>{c.write(0x42e68d1f,0,1);});
        hooks.set(0x40042cf0,c=>{assert.equal(c.r[0],1);});
        // Data and status flags of the hardware control endpoint.
        hooks.set(0x4006cc94,c=>{c.r[0]=this.incoming ? 1 : 0;});
        hooks.set(0x4006cce0,c=>{c.r[0]=this.incoming ? 8 : 0;});
        hooks.set(0x4006aaec,c=>{
            assert.ok(this.incoming);
            assert.equal(c.r[0],0); assert.equal(c.r[2],8);
            this.memory.set(this.incoming,c.r[1]-base);this.incoming=null;
            c.r[0]=0;
        });
        hooks.set(0x4006cd10,c=>{
            // The real ARM926 SDK writer loads a word whenever four bytes remain.
            if (c.r[1]>=4) assert.equal(c.r[2]&3,0,"USB FIFO source must be word-aligned");
            if (c.r[0]===0x01c19004) {
                const addr=c.r[2], len=c.r[1];
                assert.equal(c.read(0x01c19042,1),1,"Bulk IN write must select EP1");
                assert.ok(addr>=frozen && addr+len<=frozen+bytes,"Bulk must use the frozen frame");
                this.bulk.writePacket(this.memory.subarray(addr-base,addr-base+len));
                c.r[0]=len;
                return;
            }
            assert.equal(c.r[0],0x01c19000); assert.ok(c.r[1]<=64);
            const addr=c.r[2]-base, len=c.r[1];
            if (len) {
                assert.ok(addr>=0 && addr+len<=this.memory.byteLength);
                this.parts.push(Buffer.from(this.memory.subarray(addr,addr+len)));
            }
            c.r[0]=len;
        });
        hooks.set(0x4006cc3c,c=>{
            if (c.r[0]===2) {
                // Execute the stock TXPKTRDY write for EP1.
                c.resumeAt=c.r[1] ? 0x4006cb28 : 0x4006cadc;
                return;
            }
            assert.equal(c.r[0],1); this.more=!c.r[1]; c.r[0]=0;
        });
        hooks.set(0x4006cc48,c=>{c.r[0]=0;});
        // The sent-stall bit is consumed by the device at its next interrupt.
        hooks.set(0x4006c798,c=>{this.stalled=true; this.sentStall=true;});
        hooks.set(0x4006c788,c=>{c.r[0]=this.sentStall ? 4 : 0;});
        hooks.set(0x4006c7ac,c=>{this.sentStall=false;});
        // Optimize the SDK's AEABI memcpy. Assert that an LCD snapshot reads
        // exactly the fixed scanout interval into the reserved frame slot.
        hooks.set(0x40035724,c=>{
            const [dest,src,len]=c.r;
            if(len===bytes) assert.deepEqual([dest,src],[frozen,front]);
            if(len) {
                assert.ok(src>=base && dest>=base && len<=this.memory.byteLength);
                this.memory.copyWithin(dest-base,src-base,src-base+len);
            }
        });
        this.parts=[];this.stalled=false;this.sentStall=false;
    }
    setPixels(data) {
        assert.equal(data.byteLength,bytes);
        this.memory.set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength),front-base);
    }
    call(symbol,args=[]) {
        assert.ok(this.symbols.has(symbol),"Missing linked "+symbol);
        return this.cpu.run(this.symbols.get(symbol),args);
    }
    attach() {
        assert.equal(this.call("usb_snapshot_start"),1);
        this.reset();
    }
    start() {
        this.attach();
        this.transfer(standard(9,1),0,"out");
    }
    reset() {
        this.call("usb_snapshot_misc",[4]);
        this.cpu.write(0x42e68cf4,1);
        this.cpu.write(0x42e68d20,3,1);
    }
    stop() { this.call("usb_snapshot_stop"); }
    tick(millis) {
        this.cpu.write(0x42e68cd8,this.cpu.read(0x42e68cd8)+millis);
        this.call("usb_snapshot_poll");
    }
    transferBulk(endpoint,length) {
        assert.equal(endpoint,1);
        assert.ok(this.cpu.read(0x01c19048,2)&2,"EP1 TX interrupt is disabled");
        const parts=[];
        let received=0;
        while (received<length) {
            const packet=this.bulk.receivePacket();
            assert.ok(packet.length<=length-received);
            parts.push(packet);
            received+=packet.length;
            this.cpu.run(0x4006b290);
            assert.equal(this.bulk.txInterrupts,0,"USB IRQ handler did not acknowledge EP1");
            if (packet.length<this.bulk.maxPacket) break;
        }
        return Buffer.concat(parts);
    }
    transfer(setup,length,dir="in") {
        this.call("usb_snapshot_poll");
        return this.transferWithoutFrame(setup,length,dir);
    }
    // Let timing tests schedule USB interrupts and foreground frames independently.
    transferWithoutFrame(setup,length,dir="in") {
        const type = {standard:0,class:0x20,vendor:0x40}[setup.requestType];
        const recipient = {device:0,interface:1,endpoint:2}[setup.recipient];
        assert.notEqual(type,undefined); assert.notEqual(recipient,undefined);
        const packet=Buffer.alloc(8);
        packet[0]=(dir==="in"?0x80:0)|type|recipient;
        packet[1]=setup.request;
        packet.writeUInt16LE(setup.value,2);
        packet.writeUInt16LE(setup.index,4);
        packet.writeUInt16LE(length,6);
        this.incoming=packet;this.more=false;this.stalled=false;this.parts=[];
        let polls=0;
        do {
            assert.ok(++polls<=2+Math.ceil(length/64),"EP0 failed to finish packet");
            this.cpu.run(0x4006adbc);
        } while (this.more&&!this.stalled);
        if(this.stalled) {const err=new Error("EP0 STALL");err.name="StallError";throw err;}
        assert.equal(this.incoming,null,"SETUP was not consumed");
        return Buffer.concat(this.parts);
    }
}

function verify() {
    const pixels=Buffer.alloc(bytes);
    for(let i=0;i<bytes;i++) pixels[i]=(i*17+(i>>>9))&255;
    const probe=new SnapshotProbe({pixels});
    const get=(request,value,length)=>probe.transfer({...inInterface(request),value},length);
    const stall=fn=>assert.throws(fn,{name:"StallError"});
    probe.attach();
    const d=probe.transfer(standard(6,0x0100),18);
    assert.deepEqual([d.length,d.readUInt16LE(8),d.readUInt16LE(10)],[18,0x1209,1]);
    // Enumerate with the same short and full descriptor lengths as a USB host.
    assert.deepEqual(probe.transfer(standard(6,0x0100),8),d.subarray(0,8));
    probe.transfer(standard(5,37),0,"out");
    assert.equal(probe.cpu.read(0x42e68d21,1),37);
    assert.equal(probe.cpu.read(0x01c19098,1),37);
    const cfg=probe.transfer(standard(6,0x0200),255);
    function expectBulkConfig(config,type,maxPacket) {
        assert.deepEqual([...config.subarray(0,5)],[9,type,25,0,1]);
        assert.equal(config.length,25);
        assert.deepEqual([...config.subarray(13,17)],[1,255,0x46,1]);
        assert.deepEqual([...config.subarray(18,22)],[7,5,0x81,2]);
        assert.equal(config.readUInt16LE(22),maxPacket);
    }
    expectBulkConfig(cfg,2,512);
    assert.deepEqual(probe.transfer(standard(6,0x0200),9),cfg.subarray(0,9));
    const qualifier=probe.transfer(standard(6,0x0600),10);
    assert.equal(qualifier.length,10);
    const other=probe.transfer(standard(6,0x0700),255);
    expectBulkConfig(other,7,64);
    const product=probe.transfer(standard(6,0x0302,0x0409),255);
    assert.equal(product[0],product.length);
    assert.equal(product.subarray(2).toString("utf16le"),"DPOS350P Screen Snapshot");
    // Windows reads the platform capability and driver descriptors before SET_CONFIGURATION.
    assert.equal(probe.transfer(standard(8),1)[0],0);
    const bosRequest=standard(6,0x0f00);
    const bosHeader=probe.transfer(bosRequest,5);
    assert.deepEqual([...bosHeader],[5,15,33,0,1]);
    const bos=probe.transfer(bosRequest,bosHeader.readUInt16LE(2));
    assert.equal(bos.length,33);
    assert.deepEqual(bos.subarray(0,5),bosHeader);
    assert.deepEqual([...bos.subarray(5,9)],[28,16,5,0]);
    assert.equal(bos.subarray(9,25).toString("hex"),"df60ddd88945c74c9cd2659d9e648a9f");
    assert.equal(bos.readUInt32LE(25),0x06030000);
    assert.notEqual(bos[31],0);
    assert.equal(bos[32],0);

    const descriptorLength=bos.readUInt16LE(29);
    const osRequest={requestType:"vendor",recipient:"device",request:bos[31],index:7,value:0};
    const os=probe.transfer(osRequest,descriptorLength);
    assert.equal(os.length,descriptorLength);
    assert.deepEqual(probe.transfer(osRequest,10),os.subarray(0,10));
    assert.deepEqual([os.readUInt16LE(0),os.readUInt16LE(2),os.readUInt32LE(4),os.readUInt16LE(8)],
        [10,0,0x06030000,os.length]);
    // The device has one function. A nested function/configuration subset does not
    // register WinUSB for the device node that Windows actually enumerates.
    assert.deepEqual([os.readUInt16LE(10),os.readUInt16LE(12)],[20,3],
        "Expected a device-level WinUSB compatible ID immediately after the descriptor set header");
    assert.equal(os.subarray(14,22).toString("ascii"),"WINUSB\0\0");
    assert.deepEqual(os.subarray(22,30),Buffer.alloc(8));

    const property=os.subarray(30);
    assert.deepEqual([property.readUInt16LE(0),property.readUInt16LE(2),property.readUInt16LE(4)],
        [property.length,4,7]); // Registry property, REG_MULTI_SZ.
    const nameEnd=8+property.readUInt16LE(6);
    assert.equal(property.subarray(8,nameEnd).toString("utf16le"),"DeviceInterfaceGUIDs\0");
    const guid=property.subarray(nameEnd+2);
    assert.equal(guid.length,property.readUInt16LE(nameEnd));
    assert.equal(guid.toString("utf16le"),"{3D5ACF8A-595D-48BF-95B0-BD528DC3F14F}\0\0");

    // v0.2.0 used bcdDevice 0x0100. Windows caches OS descriptor support by revision.
    assert.equal(d.readUInt16LE(12),0x0102);
    probe.transfer(standard(9,1),0,"out");
    const info=get(0x40,0,16);
    assert.equal(info.toString("ascii",0,4),"FDSS");
    assert.deepEqual([...info.subarray(4,6)],[4,1]);
    assert.deepEqual([info.readUInt16LE(6),info.readUInt16LE(8),info.readUInt16LE(10),info.readUInt32LE(12)],[1022,600,chunk,bytes]);
    for(const invalid of [()=>get(0x40,0,0xffff),()=>get(0x43,0,4096),()=>get(0x66,0,0)])
        stall(invalid);
    const id=get(0x41,0,4)[0];
    assert.deepEqual([...get(0x42,id,4)],[id,2,3,3]);
    probe.setPixels(Buffer.alloc(bytes,0x55));
    const captured=[];
    for(let i=0;i<Math.ceil(bytes/chunk);i++)
        captured.push(get(0x43,(id<<9)|i,Math.min(chunk,bytes-i*chunk)));
    assert.deepEqual(Buffer.concat(captured),pixels);
    assert.equal(probe.bulk.maxPacket,512);
    assert.ok(probe.bulk.registers.get(0x01c19092)>0,"EP1 FIFO must not overlap EP0");
    stall(()=>get(0x45,id+1,4));
    assert.deepEqual([...get(0x45,id,4)],[id,2,3,0]);
    stall(()=>get(0x45,id,4));
    // A delayed interrupt while TXPKTRDY is set must leave the queued packet intact.
    const queued=probe.bulk.packet;
    probe.bulk.txInterrupts=2;
    probe.cpu.run(0x4006b290);
    assert.equal(probe.bulk.packet,queued);
    const hsPackets=Math.floor(bytes/512)*512;
    assert.deepEqual(probe.transferBulk(1,hsPackets),pixels.subarray(0,hsPackets));
    assert.deepEqual(probe.transferBulk(1,bytes-hsPackets),pixels.subarray(hsPackets));
    assert.equal(probe.bulk.packet,null,"Unexpected packet after short HS tail");
    stall(()=>get(0x43,(id<<9)|300,chunk));
    stall(()=>get(0x43,id<<9,1));
    assert.deepEqual([...get(0x44,id,4)],[id,0,3,0]);
    stall(()=>get(0x43,id<<9,chunk));
    const next=get(0x41,0,4)[0];
    assert.notEqual(next,id);
    get(0x42,next,4);
    assert.equal(get(0x43,next<<9,chunk)[0],0x55);
    get(0x45,next,4);
    assert.ok(probe.bulk.packet,"First packet must be queued before timeout");
    probe.tick(10001);
    stall(()=>get(0x43,next<<9,chunk));
    // A replacement BEGIN may interrupt a foreground copy. Run its compiled
    // SETUP dispatcher with a second register bank on the same simulated RAM.
    // Save the simulator's artificial common stack, since real IRQ and UI
    // use banked stack pointers. Do not run another foreground UI poll here.
    const interrupted=get(0x41,0,4)[0];
    const cpu=probe.cpu, originalCopy=cpu.hooks.get(0x40035724);
    const incomingSetup=0x43510000;
    probe.memory.set([0xc1,0x41,0,0,0,0,4,0],incomingSetup-base);
    cpu.hooks.set(0x40035724,c=>{
        originalCopy(c);
        if(c.r[2]!==bytes) return;
        const saved=probe.memory.slice(0x3eff000,0x3f00000);
        const irq=new cpu.constructor(cpu.m,cpu.hooks);
        irq.run(probe.symbols.get("usb_snapshot_setup"),[incomingSetup,8]);
        probe.memory.set(saved,0x3eff000);
    });
    probe.call("usb_snapshot_poll");
    cpu.hooks.set(0x40035724,originalCopy);
    const replace=interrupted===127?1:interrupted+1;
    const irq=new cpu.constructor(cpu.m,cpu.hooks);
    probe.memory.set([0xc1,0x42,replace,0,0,0,4,0],incomingSetup-base);
    probe.parts=[];
    irq.run(probe.symbols.get("usb_snapshot_setup"),[incomingSetup,8]);
    assert.deepEqual([...Buffer.concat(probe.parts)],[replace,1,3,3]);
    assert.deepEqual([...get(0x42,replace,4)],[replace,2,3,3]);
    // A physical disconnect invalidates a frame even while GET_DESCRIPTOR
    // and automatic USB re-enumeration are pending.
    probe.call("usb_snapshot_misc",[0x20]);
    stall(()=>get(0x42,replace,4));
    probe.reset();
    stall(()=>get(0x40,0,16));
    probe.cpu.write(0x42e68d20,2,1);
    expectBulkConfig(probe.transfer(standard(6,0x0200),255),2,64);
    expectBulkConfig(probe.transfer(standard(6,0x0700),255),7,512);
    probe.transfer(standard(9,1),0,"out");
    assert.equal(probe.bulk.maxPacket,64);
    const fullSpeed=get(0x41,0,4);
    assert.deepEqual([...fullSpeed].slice(1),[1,2,3]);
    assert.equal(get(0x42,fullSpeed[0],4)[2],2);
    get(0x45,fullSpeed[0],4);
    assert.deepEqual(probe.transferBulk(1,bytes),Buffer.alloc(bytes,0x55));
    assert.equal(probe.bulk.packet,null,"Unexpected packet after short FS tail");
    // End midway through a second frame, then verify the next starts at byte zero.
    const halt=(request,length,dir)=>probe.transfer({...standard(request,0,0x81),recipient:"endpoint"},length,dir);
    halt(3,0,"out");
    assert.deepEqual([...halt(0,2,"in")],[1,0]);
    const halted=get(0x41,0,4)[0];
    get(0x42,halted,4);
    stall(()=>get(0x45,halted,4));
    halt(1,0,"out");
    assert.deepEqual([...halt(0,2,"in")],[0,0]);
    const partial=get(0x41,0,4)[0];
    get(0x42,partial,4); get(0x45,partial,4);
    probe.transferBulk(1,64);
    get(0x44,partial,4);
    assert.equal(probe.bulk.packet,null,"END left a stale packet in flight");
    probe.setPixels(pixels);
    const fresh=get(0x41,0,4)[0];
    get(0x42,fresh,4); get(0x45,fresh,4);
    assert.deepEqual(probe.transferBulk(1,64),pixels.subarray(0,64));
    probe.transfer(standard(9,0),0,"out");
    assert.equal(probe.transfer(standard(8),1)[0],0);
    assert.equal(probe.bulk.packet,null,"Unconfigure left a stale packet in flight");
    stall(()=>get(0x40,0,16));
    probe.transfer(standard(9,1),0,"out");
    stall(()=>get(0x43,next<<9,chunk));
    assert.equal(get(0x40,0,16).length,16);
    probe.stop(); assert.equal(probe.call("usb_snapshot_active"),0);
    // Disk request now takes the unmodified stock GET_DESCRIPTOR path.
    probe.cpu.write(0x42e68d1f,4,1);
    const disk=probe.transfer(standard(6,0x0100),18);
    assert.deepEqual([disk.readUInt16LE(8),disk.readUInt16LE(10)],[0x0483,0x5720]);
    console.log("Verified private WinUSB descriptors, ordered EP0 packets, IRQ-driven bulk HS/FS packets with short tails, "+bytes+" identical frozen RGB565 bytes, SET_ADDRESS, FS/HS reporting, interrupted snapshot, timeout, unplug/reset and stock disk descriptor from the compiled image.");
}
// Run the actual GT911 poll against a modeled I2C controller. The ARM image
// still debounces time, arbitrates the two contacts, and latches native edges.
class TouchPoll {
    constructor(probe) {
        this.probe = probe;
        this.physical = null;
        probe.cpu.hooks.set(0x400498d4, c => {
            const [reg, addr, size] = c.r;
            if (reg === 0x814e && size === 1) {
                c.write(addr, this.physical ? 0x81 : 0, 1);
            } else {
                assert.equal(reg, 0x8150);
                assert.equal(size, 4);
                c.write(addr, this.physical[0], 2);
                c.write(addr + 2, this.physical[1], 2);
            }
            c.r[0] = 0;
        });
        probe.cpu.hooks.set(0x400498c4, c => { c.r[0] = 0; });
    }
    poll(physical = null, elapsed = 17) {
        const c = this.probe.cpu;
        this.physical = physical;
        const clock = 0x42e68cd8, touch = 0x42e68bb0;
        c.write(clock, c.read(clock) + elapsed);
        c.write(touch + 12, 0, 1); // The foreground dispatcher normally consumes the edge.
        c.run(0x400498e4);
        const b = Buffer.from(this.probe.memory.subarray(touch - base, touch - base + 20));
        return {x:b.readUInt16LE(0), y:b.readUInt16LE(2), down:[b.readUInt16LE(4),b.readUInt16LE(6)],
            up:[b.readUInt16LE(8),b.readUInt16LE(10)], edge:b[12], held:b[13], latch:[...b]};
    }
}

function verifyTouch() {
    const probe = new SnapshotProbe(), input = new TouchPoll(probe);
    const send = (phase,x,y) => {
        const ack = probe.transfer({...inInterface(0x80 + phase * 16 + (y >>> 6)),value:((y & 63) << 10) | x},4);
        assert.equal(ack.length, 4);
        assert.equal(ack.readUIntLE(1,3),0);
        return ack[0];
    };
    const expectSample = (sample, edge, held, position) => {
        assert.deepEqual([sample.edge,sample.held], [edge,held]);
        const actual = edge === 2 ? sample.up : [sample.x,sample.y];
        assert.deepEqual(actual, position);
    };
    for (const mode of [0,4]) {
        probe.cpu.write(0x42e68d1f,mode,1);
        expectSample(input.poll([63,240]),1,1,[63,240]);
        expectSample(input.poll([431,201]),0,1,[431,201]);
        expectSample(input.poll(),2,0,[431,201]);
    }
    probe.cpu.write(0x42e68d1f,0,1); // Exit File Sharing before starting mirroring.
    probe.start();
    assert.throws(() => send(0,1022,3),{name:"StallError"});
    assert.throws(() => send(0,15,600),{name:"StallError"});
    assert.equal(send(0,100,175),1);
    assert.equal(send(1,655,591),1);
    assert.equal(send(2,657,599),1);
    assert.equal(send(0,50,200),2); // Previous unconsumed quick gesture.
    expectSample(input.poll(),1,1,[100,175]);
    expectSample(input.poll(),0,1,[657,599]);
    expectSample(input.poll(),2,0,[657,599]);
    assert.equal(send(1,50,200),0);
    assert.equal(send(0,999,41),1);
    expectSample(input.poll(),1,1,[999,41]);
    const abort = input.poll([400,311]);
    expectSample(abort,2,0,[0,0]);
    assert.deepEqual(abort.down,[0,0],"A cancelled remote click retained its press origin");
    assert.equal(send(0,500,280),0);
    expectSample(input.poll([400,311]),1,1,[400,311]);
    expectSample(input.poll([420,301]),0,1,[420,301]);
    expectSample(input.poll(),2,0,[420,301]);
    for (const end of ["cancel","timeout","suspend","interface","reset","unconfigure","unplug","stop"]) {
        assert.equal(send(0,100,60),1);
        expectSample(input.poll(),1,1,[100,60]);
        if (end === "cancel") assert.equal(send(3,100,60),1);
        if (end === "timeout") probe.tick(1501);
        if (end === "suspend") probe.call("usb_snapshot_misc",[1]);
        if (end === "interface") probe.transfer({...standard(11),recipient:"interface"},0,"out");
        if (end === "reset") probe.reset();
        if (end === "unconfigure") probe.transfer(standard(9,0),0,"out");
        if (end === "unplug") probe.call("usb_snapshot_misc",[0x20]);
        if (end === "stop") probe.stop();
        expectSample(input.poll(),2,0,[0,0]);
        assert.equal(input.poll().edge,0);
        if (["reset","unconfigure","unplug"].includes(end)) {
            probe.reset();
            probe.transfer(standard(9,1),0,"out");
        }
    }
    console.log("Compiled GT911 and USB handlers: physical touch in scope and File Sharing, quick press/drag/release, local priority, stale input, coordinate bounds, cancel, expiry, reset, unconfigure, unplug and stop.");
}

// Read the actual endpoint payload and independently expand its RGB565 packets.
// Synthetic patterns exercise literal and repeat lengths across row and USB boundaries.
function unpackRle(payload) {
    const out=Buffer.alloc(bytes);
    let at=0, written=0;
    while (at<payload.length) {
        const tag=payload[at++], count=(tag&127)+1;
        const span=count*2, input=(tag&128)?2:span;
        assert.ok(at+input<=payload.length && written+span<=out.length,"Invalid RLE packet bounds");
        if (tag&128) out.fill(payload.subarray(at,at+2),written,written+span);
        else payload.copy(out,written,at,at+span);
        at+=input;
        written+=span;
    }
    assert.equal(written,out.length,"RLE output did not fill the display");
    return out;
}

function verifyLossless() {
    const probe=new SnapshotProbe();
    probe.start();
    const get=(request,value,length)=>probe.transfer({...inInterface(request),value},length);
    const stall=fn=>assert.throws(fn,{name:"StallError"});
    const count=bytes/2, noise=Buffer.alloc(bytes);
    let seed=0x9e3779b9;
    for (let i=0;i<bytes;i+=2) {
        seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
        noise.writeUInt16LE(seed&65535,i);
    }
    const alternating=Buffer.alloc(bytes);
    for(let i=0;i<bytes;i+=4) alternating.writeUInt32LE(0x07e0f81f,i);
    const mixed=Buffer.alloc(bytes,0x6a);
    const lengths=[1,2,3,127,128,129,255,256,257,1021,1022,1023];
    let position=0;
    for(let n=0;position<count;n++) {
        const end=Math.min(count,position+lengths[n%lengths.length]);
        for(let i=position;i<end;i++)
            mixed.writeUInt16LE(n%2 ? (i+n)&65535 : (n*911)&65535,2*i);
        position=end;
    }
    const exact=Buffer.alloc(bytes);
    for (let i=0;i<count;i++) exact.writeUInt16LE(Math.floor(i*5120/count)%2 ? 0xf81f : 0x07e0,2*i);
    const cases=[
        ["constant",Buffer.alloc(bytes,0x53),1],["mixed",mixed,1],
        ["5120 runs",exact,1],["alternating",alternating,0],["noise",noise,0]
    ];
    const slot=frozen-base;
    const validCanary=Buffer.alloc(32,0xc3);
    const stats=[];
    let previous=0;
    for(const [name,source,codec] of cases) {
        probe.memory.set(validCanary,slot-32);
        probe.memory.set(validCanary,slot+bytes);
        probe.setPixels(source);
        const id=get(0x46,0,4)[0];
        assert.notEqual(id,previous);
        assert.equal(get(0x42,id,4)[1],2);
        // Changing the next scanout cannot change an already prepared frame.
        probe.setPixels(Buffer.alloc(bytes,0x99));
        stall(()=>get(0x47,previous,8));
        stall(()=>get(0x47,id,7));
        const meta=get(0x47,id,8), length=meta.readUInt32LE(4);
        assert.deepEqual([...meta.subarray(0,4)],[id,codec,0,0]);
        assert.ok(length>0 && (codec?length<bytes:length===bytes));
        stall(()=>get(0x43,id<<9,chunk));
        get(0x45,id,4);
        const payload=probe.transferBulk(1,length);
        assert.equal(payload.length,length);
        assert.equal(probe.bulk.packet,null,"Unexpected packet beyond the advertised length");
        const recovered=codec ? unpackRle(payload) : payload;
        assert.ok(recovered.equals(source),name+" changed RGB565 pixels");
        for (const where of [slot-32,slot+bytes])
            assert.ok(validCanary.equals(probe.memory.subarray(where,where+32)),name+" overran the frozen frame");
        get(0x44,id,4);
        stall(()=>get(0x47,id,8));
        previous=id;
        stats.push(name+" "+length+" B");
    }
    // A replacement plain BEGIN and a bus reset each discard queued compressed bytes.
    probe.setPixels(mixed);
    const rle=get(0x46,0,4)[0];
    get(0x45,rle,4);
    assert.ok(probe.bulk.packet);
    const raw=get(0x41,0,4)[0];
    assert.equal(probe.bulk.packet,null);
    stall(()=>get(0x47,rle,8)); stall(()=>get(0x47,raw,8));
    get(0x45,raw,4);
    assert.ok(probe.transferBulk(1,bytes).equals(mixed));
    // Replace an adaptive request halfway through its compiled encoder. Execute
    // the setup ISR on a separate register bank, preserving the model's shared
    // stack just as in the interrupted raw-copy regression.
    const old=get(0x46,0,4)[0];
    const cpu=probe.cpu, read=cpu.read, setupAddress=0x43510000;
    function interrupt(request,value) {
        const saved=probe.memory.slice(0x3eff000,0x3f00000);
        const irq=new cpu.constructor(cpu.m,cpu.hooks);
        probe.memory.set([0xc1,request,value,0,0,0,4,0],setupAddress-base);
        probe.parts=[];
        irq.run(probe.symbols.get("usb_snapshot_setup"),[setupAddress,8]);
        probe.memory.set(saved,0x3eff000);
        return Buffer.concat(probe.parts);
    }
    let replacement=0;
    cpu.read=function(address,size) {
        if(!replacement && address>=front+bytes/2 && address<front+bytes)
            replacement=interrupt(0x41,0)[0];
        return read.call(this,address,size);
    };
    try { probe.call("usb_snapshot_poll"); } finally { cpu.read=read; }
    assert.ok(replacement && replacement!==old,"No replacement inside the encoder");
    assert.equal(interrupt(0x42,replacement)[1],1,"Old encode marked a newer raw frame ready");
    probe.setPixels(noise);
    get(0x45,replacement,4);
    assert.ok(probe.transferBulk(1,bytes).equals(noise));
    probe.setPixels(mixed);
    const resetId=get(0x46,0,4)[0];
    get(0x45,resetId,4);
    probe.reset();
    assert.equal(probe.bulk.packet,null);
    probe.transfer(standard(9,1),0,"out");
    stall(()=>get(0x47,resetId,8));
    probe.stop();
    console.log("Compiled adaptive Bulk round trips: "+stats.join(", ")+". Bounds, snapshot isolation, replacement and reset passed.");
}

function verifyTiming() {
    const probe = new SnapshotProbe();
    const cpu = probe.cpu, clock = 0x42e68cd8;
    const get = (request,value,length) => probe.transferWithoutFrame({...inInterface(request),value},length);
    const stall = fn => assert.throws(fn,{name:"StallError"});
    function cadence() {
        const reply = get(0x49,0,8);
        assert.equal(reply.length,8);
        return [reply.readUInt32LE(0),reply.readUInt32LE(4)];
    }
    function timing(token) {
        const reply = get(0x48,token,16);
        assert.equal(reply.length,16);
        assert.equal(reply[0],token);
        assert.equal(reply.readUInt16LE(2),0);
        return [reply[1],reply.readUInt32LE(4),reply.readUInt32LE(8),reply.readUInt32LE(12)];
    }
    probe.start();
    assert.deepEqual(cadence(),[0,0]);
    stall(() => get(0x49,1,8));
    stall(() => get(0x49,0,7));
    // Simulate timer ticks across a rollover without using wall-clock time.
    // Advance the clock during the copy to separate queue time and preparation.
    cpu.write(clock,0xfffffff0);
    const raw = get(0x41,0,4);
    assert.deepEqual([...raw.subarray(1)],[1,3,3]);
    const token = raw[0];
    stall(() => timing(token));
    cpu.write(clock,0xfffffff8);
    assert.equal(get(0x42,token,4)[1],1);
    const memcpy = cpu.hooks.get(0x40035724);
    cpu.hooks.set(0x40035724,c => {
        memcpy(c);
        if (c.r[2] === bytes) c.write(clock,c.read(clock) + 7);
    });
    probe.tick(12);
    assert.deepEqual(timing(token),[0,0,20,7]);
    assert.deepEqual(cadence(),[4,1]);
    stall(() => get(0x48,token,15));
    stall(() => timing(token + 1));
    // The returned timing belongs to the ready generation even after more UI frames.
    probe.tick(24);
    assert.deepEqual(cadence(),[35,2]);
    assert.deepEqual(timing(token),[0,0,20,7]);
    get(0x44,token,4);
    stall(() => timing(token));
    probe.tick(15);
    assert.deepEqual(cadence(),[50,3]);

    cpu.write(clock,55);
    const lossless = get(0x46,0,4)[0];
    cpu.write(clock,60);
    assert.equal(get(0x42,lossless,4)[1],1);
    const read = cpu.read;
    let sawSource = false;
    cpu.read = function(address,size) {
        if (!sawSource && address >= front && address < front + bytes) {
            sawSource = true;
            this.write(clock,80);
        }
        return read.call(this,address,size);
    };
    try { probe.tick(10); } finally { cpu.read = read; }
    assert.ok(sawSource);
    assert.deepEqual(timing(lossless),[1,20,15,10]);
    assert.deepEqual(cadence(),[70,4]);

    probe.reset();
    stall(() => timing(lossless));
    stall(() => cadence());
    probe.transferWithoutFrame(standard(9,1),0,"out");
    assert.deepEqual(cadence(),[0,0]);
    stall(() => timing(lossless));
    probe.stop();
    console.log("Compiled timing replies passed for Raw, Lossless, clock rollover, foreground-only cadence, stale tokens, END and reset.");
}

function verifyNormalWait() {
    const first = Buffer.alloc(bytes,0x52), next = Buffer.from(first);
    first.writeUInt16LE(0x07e0,0);
    next.writeUInt16LE(0x001f,bytes-2);
    const probe = new SnapshotProbe({pixels:first}), cpu = probe.cpu;
    new TouchPoll(probe); // No physical contact throughout the entire test.
    const clock = 0x42e68cd8, touch = 0x42e68bb0, acqReady = 0x40544e68 + 0x38;
    const get = (request,value,length) => probe.transferWithoutFrame({...inInterface(request),value},length);
    const advance = ms => cpu.write(clock,cpu.read(clock)+ms);
    const uiCount = () => get(0x49,0,8).readUInt32LE(4);
    function expectBulkPixels(id,expected) {
        const meta = get(0x47,id,8);
        assert.equal(meta[1],1,"The test pattern should use lossless RLE");
        get(0x45,id,4);
        assert.ok(unpackRle(probe.transferBulk(1,meta.readUInt32LE(4))).equals(expected),
            "The host must receive the pixels on the LCD for this generation");
        get(0x44,id,4);
    }

    // Run the stock acquisition wait itself, including its stock touch service.
    // Stop the CPU at a test breakpoint if it keeps waiting after two service
    // calls. A real FPGA edge and a real touch must still exit by themselves.
    const breakpoint = new Error("acquisition still waiting");
    let polls = 0, fpgaDone = false;
    cpu.hooks.set(0x4003f9d0,() => {
        if (++polls === 2502) throw breakpoint;
        cpu.write(acqReady,Number(fpgaDone),1);
    });
    function idleSlice(ms) {
        advance(ms);
        polls = 0;
        assert.throws(() => cpu.run(0x4003fcc0),error => error === breakpoint,
            "A snapshot must not manufacture a trigger or touch to exit Normal wait");
        assert.equal(cpu.read(touch+0x15,1),0);
        assert.equal(cpu.read(acqReady,1),0);
    }
    probe.start();
    cpu.write(touch+0x16,1,1); // Factory enables its foreground input service.
    const initial = get(0x46,0,4);
    idleSlice(700);
    assert.equal(get(0x42,initial[0],4)[1],2,"The current FRONT must be ready before any redraw or touch");
    assert.equal(initial[3]&2,2,"Firmware must advertise next-update capture");
    assert.equal(uiCount(),0,"Reading an idle LCD must not count as a UI update");
    expectBulkPixels(initial[0],first);

    // Reconnect on the same static display; plain Raw/EP0 must also start.
    probe.reset();
    probe.transferWithoutFrame(standard(9,1),0,"out");
    const raw = get(0x41,0,4)[0];
    idleSlice(700);
    assert.equal(get(0x42,raw,4)[1],2);
    assert.ok(get(0x43,raw<<9,chunk).equals(first.subarray(0,chunk)));
    get(0x44,raw,4);
    assert.equal(uiCount(),0);

    // A redraw can land while USB is between END and the next BEGIN. If the
    // instrument immediately blocks in acquisition, this is its last new view.
    let redraw = next;
    cpu.hooks.set(0x4003cf58,() => probe.setPixels(redraw));
    probe.call("usb_snapshot_frame_complete");
    const missed = get(0x46,1,4)[0];
    idleSlice(700);
    assert.equal(get(0x42,missed,4)[1],2,"Deliver a genuine redraw that preceded BEGIN");
    expectBulkPixels(missed,next);
    assert.equal(uiCount(),1);

    const follow = get(0x46,1,4)[0];
    for (let n=0; n<6; ++n) {
        idleSlice(2250);
        assert.deepEqual([...get(0x42,follow,4).subarray(0,2)],[follow,1],
            "The next-update token must stay pending through a long idle period");
    }
    assert.equal(uiCount(),1);
    fpgaDone = true;
    polls = 0;
    cpu.run(0x4003fcc0);
    assert.equal(polls,1,"FPGA-ready should immediately return to the original caller");
    assert.equal(get(0x42,follow,4)[1],1,"Ready acquisition alone does not publish LCD pixels");
    fpgaDone = false;

    const x = 155, y = 93;
    assert.equal(get(0x80+(y>>>6),((y&63)<<10)|x,4)[0],1);
    advance(17); // Allow the stock GT911 polling interval to elapse.
    polls = 0;
    cpu.run(0x4003fcc0);
    assert.equal(polls,2500,"The remote touch should wake the factory loop on its first event service");
    assert.equal(cpu.read(acqReady,1),0);
    assert.deepEqual([cpu.read(touch,2),cpu.read(touch+2,2),cpu.read(touch+0x15,1)],[x,y,1]);
    assert.equal(get(0x42,follow,4)[1],1,"Touch alone must not publish the old LCD as a new frame");
    redraw = first;
    probe.call("usb_snapshot_frame_complete");
    assert.equal(uiCount(),2);
    assert.equal(get(0x42,follow,4)[1],2);
    expectBulkPixels(follow,first);
    probe.stop();
    console.log("Normal wait passed for a frozen first frame, reconnect, long pending next update, FPGA-ready, remote touch, real redraw and UI cadence.");
}

module.exports={SnapshotProbe,TouchPoll};
if(require.main===module) { verifyNormalWait(); verifyTiming(); verifyTouch(); verify(); verifyLossless(); }
