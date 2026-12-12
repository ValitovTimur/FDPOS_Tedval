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
            assert.equal(c.r[0],0x01c19000); assert.ok(c.r[1]<=64);
            const addr=c.r[2]-base, len=c.r[1];
            if (len) {
                assert.ok(addr>=0 && addr+len<=this.memory.byteLength);
                this.parts.push(Buffer.from(this.memory.subarray(addr,addr+len)));
            }
            c.r[0]=len;
        });
        hooks.set(0x4006cc3c,c=>{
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
    transfer(setup,length,dir="in") {
        this.call("usb_snapshot_poll");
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
    assert.deepEqual([...cfg.subarray(13,17)],[0,255,0x46,1]);
    assert.deepEqual(probe.transfer(standard(6,0x0200),9),cfg.subarray(0,9));
    const qualifier=probe.transfer(standard(6,0x0600),10);
    assert.equal(qualifier.length,10);
    const other=probe.transfer(standard(6,0x0700),255);
    assert.equal(other[1],7);
    assert.deepEqual(other.subarray(2),cfg.subarray(2));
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
    assert.equal(d.readUInt16LE(12),0x0101);
    probe.transfer(standard(9,1),0,"out");
    const info=get(0x40,0,16);
    assert.equal(info.toString("ascii",0,4),"FDSS");
    assert.deepEqual([...info.subarray(4,6)],[1,1]);
    assert.deepEqual([info.readUInt16LE(6),info.readUInt16LE(8),info.readUInt16LE(10),info.readUInt32LE(12)],[1022,600,chunk,bytes]);
    for(const invalid of [()=>get(0x40,0,0xffff),()=>get(0x43,0,4096),()=>get(0x66,0,0)])
        stall(invalid);
    const id=get(0x41,0,4)[0];
    assert.deepEqual([...get(0x42,id,4)],[id,2,3,0]);
    probe.setPixels(Buffer.alloc(bytes,0x55));
    const captured=[];
    for(let i=0;i<Math.ceil(bytes/chunk);i++)
        captured.push(get(0x43,(id<<9)|i,Math.min(chunk,bytes-i*chunk)));
    assert.deepEqual(Buffer.concat(captured),pixels);
    stall(()=>get(0x43,(id<<9)|300,chunk));
    stall(()=>get(0x43,id<<9,1));
    assert.deepEqual([...get(0x44,id,4)],[id,0,3,0]);
    stall(()=>get(0x43,id<<9,chunk));
    const next=get(0x41,0,4)[0];
    assert.notEqual(next,id);
    get(0x42,next,4);
    assert.equal(get(0x43,next<<9,chunk)[0],0x55);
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
    assert.deepEqual([...Buffer.concat(probe.parts)],[replace,1,3,0]);
    assert.deepEqual([...get(0x42,replace,4)],[replace,2,3,0]);
    // A physical disconnect invalidates a frame even while GET_DESCRIPTOR
    // and automatic USB re-enumeration are pending.
    probe.call("usb_snapshot_misc",[0x20]);
    stall(()=>get(0x42,replace,4));
    probe.reset();
    stall(()=>get(0x40,0,16));
    probe.transfer(standard(9,1),0,"out");
    probe.cpu.write(0x42e68d20,2,1);
    const fullSpeed=get(0x41,0,4);
    assert.deepEqual([...fullSpeed].slice(1),[1,2,0]);
    assert.equal(get(0x42,fullSpeed[0],4)[2],2);
    probe.transfer(standard(9,0),0,"out");
    assert.equal(probe.transfer(standard(8),1)[0],0);
    stall(()=>get(0x40,0,16));
    probe.transfer(standard(9,1),0,"out");
    stall(()=>get(0x43,next<<9,chunk));
    assert.equal(get(0x40,0,16).length,16);
    probe.stop(); assert.equal(probe.call("usb_snapshot_active"),0);
    // Disk request now takes the unmodified stock GET_DESCRIPTOR path.
    probe.cpu.write(0x42e68d1f,4,1);
    const disk=probe.transfer(standard(6,0x0100),18);
    assert.deepEqual([disk.readUInt16LE(8),disk.readUInt16LE(10)],[0x0483,0x5720]);
    console.log("Verified private WinUSB descriptors, ordered EP0 packets, "+bytes+" frozen RGB565 bytes, SET_ADDRESS, FS/HS reporting, interrupted snapshot, timeout, unplug/reset and stock disk descriptor from the compiled image.");
}
module.exports={SnapshotProbe};
if(require.main===module) verify();
