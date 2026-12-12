"""Prepare the R21 instrument model for development or the released firmware."""
import argparse
import base64
import hashlib
import re
import sys
import zlib
from pathlib import Path

# The project-local embedded Python omits the script directory from sys.path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from firmware_version import ISO_FILENAME

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "local/simulator/DPOS350P-JS-0.7.23-R21.html"
ISO = ROOT / "build/math" / ISO_FILENAME
OUTPUT = MODEL.with_name("FDPOS_Tedval.html")
R21_SHA256 = "0ff97fad50c4703c407dd534f4ea766915b3d499359459123d18fd28f1f917bb"


def replace_once(text, old, new):
    if text.count(old) != 1:
        raise SystemExit(f"Unexpected R21 simulator layout at {old!r}")
    return text.replace(old, new)


def render(source, iso, filename, symbols):
    if hashlib.sha256(source).hexdigest() != R21_SHA256:
        raise SystemExit("Unexpected R21 simulator. Prepare it with tools/setup-inputs.ps1.")
    text = source.decode("utf-8")
    image = base64.b64encode(iso).decode("ascii")
    text = replace_once(text, "let selectedIso=bundledIso, isoName=null;",
                        f"let selectedIso=from64('{image}'), isoName='{filename}';")
    text = replace_once(text, "let panel, selectedBin=bundledBin,",
                        "let panel, selectedBin=null,")
    # Keep the instrument model identical for the stock reference and our ISO.
    # Other R21 profiles retain their upstream board model.
    detect = "p.centerFirmware=c.read(0x40052314)===0xe51ff004;"
    def by_crc(name):
        if len(symbols) == 1 and name != "math_capture_calibration":
            return f"p.mathCaptureCalibration?{next(iter(symbols.values()))[name]}:0"
        return "".join(f"projectCrc===0x{crc:08x}?{values[name]}:"
                       for crc, values in symbols.items()) + "0"

    text = replace_once(text, detect,
                        "const projectCrc=iso?crc32(iso):null;"
                        f"p.mathCaptureCalibration={by_crc('math_capture_calibration')};"
                        "p.projectCapture=projectCrc===0x0c65d29e||!!p.mathCaptureCalibration;"
                        f"c.projectMathEnabled={by_crc('math_enabled')};"
                        f"p.hiddenTraceMask={by_crc('math_trace_hidden_mask')};"
                        + detect[:-1] + """||p.projectCapture;
  if(p.projectCapture){
    // R21 resumes from a running instrument checkpoint and omits the power
    // service from its UI loop. Supply the averaged six-bit LRADC reading
    // to the ISO's own conversion, preserving its stored calibration.
    const batteryAverage=0x42e68ca4;
    p.setBatteryAdc=code=>{
      if(!Number.isInteger(code)||code<0||code>63)throw RangeError("Battery LRADC code must be 0..63");
      c.write(batteryAverage,code);
      c.run(0x4004a2d0);
    };
    p.setBatteryAdc(c.read(batteryAverage));
    p.inputs.bindTracePicking();
    // Model the two acquisition paths. The original dispatcher still handles
    // freeze/STOP and calls runtime_state_commit_copy after a completed capture.
    p.hooks.delete(0x400419cc);
    const acquire=()=>{
      // While a plot drag requests repeat events, acq_wait_done can return to
      // service the touch before another FPGA record is ready. The sweep path
      // likewise waits out a held touch. Leave the guest's last record intact.
      const touched=c.read(TOUCH+0x0d,1);
      const waiting=touched && (c.read(0x42e61ff8,1) || c.read(SYS+0x28,1));
      c.write(SYS+0x38,!waiting && p.inputs.sample(true)?1:0,1);
    };
    p.hooks.set(0x40041918,acquire);  // full acquisition
    p.hooks.set(0x4004191c,acquire);  // slow sweep
  }""")
    usb_board = (ROOT / "tools/simulator-usb-selector.js").read_text(encoding="utf-8")
    text = replace_once(text, "p.inputs.bindTracePicking();",
                        "if (p.mathCaptureCalibration) {\n" + usb_board + "\n}\n    p.inputs.bindTracePicking();")
    # GCC uses the ARM-state multiply-subtract instruction in the integer
    # scale reduction. The original R21 display CPU only decodes Thumb MLS.
    multiply = "    if((w&0xfc000f0)===0x0000090)"
    text = replace_once(text, multiply, """    if((w&0x0ff000f0)===0x00600090){
      r[n]=r[d]-Math.imul(r[m],r[(w>>>8)&15]);
      return;
    }
""" + multiply)
    # R21 normally replaces both physical painters with a fast display model.
    # Our ISO runs its native density calculation over up to 201000 pairs in
    # each pane. Dense Zoom and a full Measure scan can both exceed the
    # original instruction budget even when Color temperature is off.
    runner = "  run(entry,args=[],max=15000000) {"
    text = replace_once(text, runner, runner + """
    if ((entry===0x4003ca88 || entry===0x40052098) && this.projectMathEnabled &&
        this.read(this.projectMathEnabled,1))
      max=Math.max(max,250000000);
""")
    # Real hardware polls a stationary touch. R21 otherwise sends only a press
    # and release for this button. Feed one additional held sample using the
    # same pointer queue and clock as the stock centre-button long press.
    stock_hold = "lastPoint[0]>=955 && lastPoint[1]>=150 && lastPoint[1]<225"
    known_crc = " || ".join(f"lastFrame.isoCRC==='{crc:08X}'" for crc in symbols)
    if len(symbols) > 1:
        known_crc = f"({known_crc})"
    selector_hold = (f"{known_crc} && "
                     "lastPoint[1]>=295 && lastPoint[1]<=365")
    text = replace_once(text, stock_hold, "lastPoint[0]>=955 && "
                        f"((lastPoint[1]>=150 && lastPoint[1]<225) || ({selector_hold}))")
    # Stock stores a horizontal delay in pixel steps of time/div. Both
    # virtual signal paths must reference the same physical time in seconds.
    delay = "Number(c.m.getBigInt64(SYS-RAM+0x570,true))*1e-12"
    if text.count(delay) != 2:
        raise SystemExit("Unexpected R21 horizontal delay conversion")
    text = text.replace(delay, delay + "/(this.panel.projectCapture?c.read(SYS+0x1c,2):1)")
    capture_model = (ROOT / "tools/simulator-capture.js").read_text(encoding="utf-8")
    text = replace_once(text, "  captureADC(){", capture_model + "\n  captureADC(){")
    # R21 knows only its analytic generator shapes. Capture uses the final
    # native 14-bit DAC table, including the firmware's own resampler.
    text = replace_once(text, "function signalShape(w,p,d){", """function signalShape(w,p,d,capture){
  if(capture){
    const sample=capture.words[Math.floor(phaseOf(p)*capture.words.length)];
    return (sample-capture.midpoint)/capture.amplitude;
  }""")
    text = replace_once(text, "    return {hz,vpp,offset,wave,phase:0,duty};",
                        """    const capture=wave===14 && this.panel.projectCapture ? this.capturePlayback() : null;
    return {hz,vpp,offset,wave,phase:0,duty,capture};""")
    if text.count("sig.duty/100)") != 2:
        raise SystemExit("Unexpected R21 generator sampling calls")
    text = text.replace("sig.duty/100)", "sig.duty/100,sig.capture)")
    text = replace_once(text, "const n=Math.min(201000,c.read(SYS+0x454));", """const full=this.panel.projectCapture&&!c.read(SYS+0x28,1);
    const n=Math.min(201000,c.read(SYS+(full?0x2b0:0x454)));""")
    guard = "if(!n||!rate||c.read(SYS+0x3c,1))return;"
    text = replace_once(text, guard, guard + """
    const segments=this.panel.projectCapture?this.prepareCaptureSegments():1;
    if(!segments)return;""")
    trigger = "      const triggerIndex=c.read(SYS+0x38c);"
    text = replace_once(text, trigger, """      if(this.panel.projectCapture){
        this.captureChannelSegments(k,sig,rate,gain,zero,off,segments);
        continue;
      }
""" + trigger)
    # captureADC returns early on STOP, an empty buffer or an invalid rate.
    # A virtual sweep fills all n words at once. The native dispatcher commits
    # period, horizontal index, delay, sample rate, gains and zeros together.
    end = "    }\n  }\n  sample(){"
    text = replace_once(text, end, """    }
    // Publish the per-channel calibration with this pair of Q6 buffers.
    // The address is set only for the matching Math ISO.
    if(this.panel.mathCaptureCalibration){
      for(let k=0;k<2;k++){
        const pair=this.panel.mathCaptureCalibration+8*k;
        const enabled=c.read(SYS+(k?0x102:0x3e),1);
        c.write(pair,enabled?c.read(SYS+(k?0x110:0x50)):0);
        c.write(pair+4,c.read(SYS+(k?0x120:0x60)));
      }
    }
    if(this.panel.projectCapture && c.read(SYS+0x28,1))c.write(SYS+0x6fc,n);
    return true;
  }
  sample(){""")
    # R21 also generates a fresh ADC record from the display painter. On the
    # project board the acquisition dispatcher owns both virtual channel
    # samples and Q6; the painter already pans its last samples via panDelta.
    text = replace_once(text, "  sample(){", """  sample(acquiring=false){
    if(this.panel.projectCapture && !acquiring)return;""")
    epoch = "this.acqCenter=center;this.acqPan=pan;"
    text = replace_once(text, epoch + "if(this.panel.centerFirmware)this.captureADC();",
                        """const previousCenter=this.acqCenter,previousPan=this.acqPan;
    this.acqCenter=center;this.acqPan=pan;
    if(this.panel.centerFirmware && !this.captureADC() && this.panel.projectCapture){
      this.acqCenter=previousCenter;this.acqPan=previousPan;
      return;
    }""")
    text = replace_once(text, "if(mode===1&&locked)c.write(SYS+0x3c,1,1);",
                        "if(mode===1&&locked)c.write(SYS+0x3c,1,1);\n    return true;")
    text = replace_once(text, "if(c.read(SYS+0x42,1)||c.read(SYS+0x106,1))this.inputs.captureADC();",
                        "if(!this.projectCapture && (c.read(SYS+0x42,1)||c.read(SYS+0x106,1)))this.inputs.captureADC();")
    # When a free-running acquisition is stopped, the display no longer
    # calls sample() to clear freeRunning. Stop the repaint timer explicitly.
    text = replace_once(text, "if(!reading&&!panel.inputs.freeRunning)return;",
                        "if(!reading&&(!panel.inputs.freeRunning||(panel.projectCapture&&panel.cpu.read(SYS+0x3c,1))))return;")
    # R21 bypasses the stock four-trace renderer at 0x4003c970. Recreate
    # both time windows from the guest acquisition for these two known images.
    zoom_model = (ROOT / "tools/simulator-zoom.js").read_text(encoding="utf-8")
    text = replace_once(text, "  xy(base,y0,height,colors){", zoom_model + "\n  xy(base,y0,height,colors){")
    xy = "if(c.read(SYS+0x652,1)){this.xy(base,y0,height,colors);return;}"
    text = replace_once(text, xy, xy + "\n    if(this.panel.projectCapture && c.read(SYS+0x2aa,1)){this.drawZoom(base,colors);return;}")
    # R21 draws the regular Y(t) display from its JS input model instead of
    # updating the native picking buffers. Record the exact clipped columns
    # painted this frame. Reset before early returns (empty data, 0% light).
    sample = "this.sample();if(!this.valid)return;"
    text = replace_once(text, sample, "if(this.panel.projectCapture)this.drawnTraces=[];" + sample)
    channel = "const buf=this.samples[k],col=colors[k];"
    text = replace_once(text, channel, "if(this.traceHidden(k))continue;" + channel
                        + "const ranges=this.panel.projectCapture?this.traceColumns(k,width+1):null;")
    pixels = "for(let j=low;j<=high;j++)c.u16[base+(y0+j)*W+x0+x]=col;"
    text = replace_once(text, pixels,
                        "if(ranges&&low<=high){ranges[2*(x+1)]=y0+low;ranges[2*(x+1)+1]=y0+high;}"
                        + pixels)
    # R21 starts from an already-booted RAM checkpoint and erases its virtual
    # SPI on every restart. Keep just the factory slot selector and five profiles.
    # The ISO itself formats, serializes and applies the contents of each sector.
    configure = """let profileRecords = {};
const profileSize = 4096;
function mountProfiles(p) {
  const c = p.cpu;
  const selector = SYS + 0x7c0;
  p.profileSectors = Array.from({length: 6}, (_, i) => c.read(SYS + 0x7c4 + 4*i));
  let persisted = false;
  for (const [slot, address] of p.profileSectors.entries()) {
    const record = profileRecords[address];
    if (record && typeof record.data === 'string' && record.data.length === 5464) {
      try {
        const bytes = from64(record.data);
        if (bytes.length === profileSize && crc32(bytes) === record.crc) {
          p.flash.set(bytes, address);
          persisted = true;
          continue;
        }
      } catch {} // An invalid browser record is treated as an uninitialized slot.
    }
    c.write(selector, slot || 1, 1);
    c.run(slot ? 0x4004435c : 0x40043eec);
  }
  c.run(0x40043f20);  // Factory boot reads its power-on selection, then its slot.
  if (c.read(selector, 1) < 1 || c.read(selector, 1) > 5) c.write(selector, 1, 1);
  if (persisted) {
    c.run(0x400443d4);
    c.run(0x4003e708);
    c.run(0x4004d18c);
  }
}
function commitProfiles(p, previousFlash) {
  if (!p.profileSectors) return;
  const changed = {};
  for (const address of p.profileSectors) {
    const bytes = p.flash.subarray(address, address + profileSize);
    if (bytes.some((v, i) => v !== previousFlash[address + i])) {
      const record = {data: btoa(String.fromCharCode(...bytes)), crc: crc32(bytes)};
      changed[address] = profileRecords[address] = record;
    }
  }
  if (Object.keys(changed).length) postMessage({type: 'savedProfiles', changed});
}
"""
    text = replace_once(text, "function getPages(){", (ROOT / "tools/simulator-sd.js").read_text(encoding="utf-8") + "\n" + configure + "function getPages(){")
    text = replace_once(text, "  applySettings(p,settings);p.paint();",
                        "  if(p.projectCapture){ mountProfiles(p); if(projectSD)await projectSD.mount(p); }\n  applySettings(p,settings);p.paint();")
    text = replace_once(text, "if(msg.type==='init')uiLanguage",
                        "if(msg.type==='init'){ profileRecords=msg.profiles||{}; if(msg.sd)projectSD=new ProjectSD(); }\n        if(msg.type==='init')uiLanguage")
    text = replace_once(text, "panel.event(x,y,phase);", """const inCapture = panel.projectCapture && panel.menu().includes(28);
        panel.event(x,y,phase);
        if(panel.projectCapture && !inCapture && panel.menu().includes(28)){
          // R21 accelerates scope drawing. Run the stock preparation of the physical
          // sample arrays consumed by Capture Output once the acquisition is frozen.
          for(let ch=0;ch<2;ch++) {
            if(!panel.cpu.read(SYS+(ch?0x102:0x3e),1))continue;
            for(const fn of [0x4005f90c,0x4003c0ac,0x4003c158,0x4003c314])panel.cpu.run(fn,[ch]);
          }
        }""")
    text = replace_once(text, "panel.cpu.u8.set(checkpoint.ram);",
                        "if(panel.card)panel.card.pending.clear();panel.cpu.u8.set(checkpoint.ram);")
    text = replace_once(text, "if(phase===2)checkpoint=null;",
                        "if(phase===2 && checkpoint){if(panel.card)await panel.card.commit();commitProfiles(panel,checkpoint.flash);checkpoint=null;}")
    text = replace_once(text, "function startWorker(){", """const profileKey = 'FDPOS_Tedval.20250619.config';
function readProfiles() {
  try {
    const data = JSON.parse(localStorage.getItem(profileKey));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {}
  return {};
}
function startWorker(){""")
    text = replace_once(text, "    if(msg.type==='waitingIso')", """    if(msg.type==='savedProfiles'){
      try { localStorage.setItem(profileKey, JSON.stringify({...readProfiles(), ...msg.changed})); }
      catch {} // If browser storage is disabled, Reset still uses the worker's copy.
      return;
    }
    if(msg.type==='waitingIso')""")
    text = replace_once(text, "worker.postMessage({type:'init',lang:language});",
                        "worker.postMessage({type:'init',lang:language,profiles:readProfiles(),sd:new URLSearchParams(location.search).get('sd')!=='0'});")
    return text


def build():
    iso = ISO.read_bytes()
    link_map = ISO.with_name("math.map").read_text(encoding="utf-8")
    symbols = {}
    for name in ("math_capture_calibration", "math_enabled", "math_trace_hidden_mask"):
        match = re.search(rf"^\s*(0x[0-9a-fA-F]+)\s+{name}\s*$", link_map, re.MULTILINE)
        if not match:
            raise SystemExit(f"Missing {name} in math.map. Rebuild the Math ISO first.")
        symbols[name] = match[1]
    text = render(MODEL.read_bytes(), iso, ISO.name, {zlib.crc32(iso): symbols})
    OUTPUT.write_bytes(text.encode("utf-8"))
    print(f"{OUTPUT}  ISO CRC32 {zlib.crc32(iso):08X}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pages", action="store_true", help="Build only the published release collection")
    if parser.parse_args().pages:
        from simulator_pages import publish
        publish(MODEL, render)
    else:
        build()
