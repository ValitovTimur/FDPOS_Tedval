"""Prepare the local R21 instrument model for the built Math firmware."""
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


def build():
    source = MODEL.read_bytes()
    if hashlib.sha256(source).hexdigest() != R21_SHA256:
        raise SystemExit("Unexpected R21 simulator. Prepare it with tools/setup-inputs.ps1.")
    text = source.decode("utf-8")
    iso = ISO.read_bytes()
    link_map = ISO.with_name("math.map").read_text(encoding="utf-8")
    calibration = re.search(r"^\s*(0x[0-9a-fA-F]+)\s+math_capture_calibration\s*$", link_map, re.MULTILINE)
    if not calibration:
        raise SystemExit("Missing Math capture calibration in math.map. Rebuild the Math ISO first.")
    math_enabled = re.search(r"^\s*(0x[0-9a-fA-F]+)\s+math_enabled\s*$", link_map, re.MULTILINE)
    if not math_enabled:
        raise SystemExit("Missing Math enable flag in math.map.")
    image = base64.b64encode(iso).decode("ascii")
    text = replace_once(text, "let selectedIso=bundledIso, isoName=null;",
                        f"let selectedIso=from64('{image}'), isoName='{ISO.name}';")
    text = replace_once(text, "let panel, selectedBin=bundledBin,",
                        "let panel, selectedBin=null,")
    # Keep the instrument model identical for the stock reference and our ISO.
    # Other R21 profiles retain their upstream board model.
    detect = "p.centerFirmware=c.read(0x40052314)===0xe51ff004;"
    text = replace_once(text, detect,
                        "const projectCrc=iso?crc32(iso):null;"
                        f"p.mathCaptureCalibration=projectCrc===0x{zlib.crc32(iso):08x}?{calibration[1]}:0;"
                        "p.projectCapture=projectCrc===0x0c65d29e||!!p.mathCaptureCalibration;"
                        f"c.projectMathEnabled=p.mathCaptureCalibration?{math_enabled[1]}:0;"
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
    const acquire=()=>c.write(SYS+0x38,p.inputs.captureADC()?1:0,1);
    p.hooks.set(0x40041918,acquire);  // full acquisition
    p.hooks.set(0x4004191c,acquire);  // slow sweep
  }""")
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
    # each pane. Two dense Zoom panes can exceed the normal UI step budget.
    runner = "  run(entry,args=[],max=15000000) {"
    text = replace_once(text, runner, runner + """
    if ((entry===0x4003ca88 || entry===0x40052098) && this.projectMathEnabled &&
        this.read(this.projectMathEnabled,1) && this.read(0x40544e68+0x653,1))
      max=Math.max(max,250000000);
""")
    # Real hardware polls a stationary touch. R21 otherwise sends only a press
    # and release for this button. Feed one additional held sample using the
    # same pointer queue and clock as the stock centre-button long press.
    stock_hold = "lastPoint[0]>=955 && lastPoint[1]>=150 && lastPoint[1]<225"
    selector_hold = (f"lastFrame.isoCRC==='{zlib.crc32(iso):08X}' && "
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
    trigger = "      const triggerIndex=c.read(SYS+0x38c);"
    text = replace_once(text, trigger, """      if(this.panel.projectCapture){
        this.captureChannelSegments(k,sig,rate,gain,zero,off);
        continue;
      }
""" + trigger)
    # captureADC returns early on STOP, an empty buffer or an invalid rate.
    # A virtual sweep fills all n words at once. The native dispatcher commits
    # period, horizontal index, delay, sample rate, gains and zeros together.
    end = "    }\n  }\n  sample(){"
    text = replace_once(text, end, """    }
    // Publish the calibration with the Q6 words here: captureADC is also
    // called by the virtual panel outside the ARM acquisition dispatcher.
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
    text = replace_once(text, channel, channel
                        + "const ranges=this.panel.projectCapture?this.traceColumns(k,width+1):null;")
    pixels = "for(let j=low;j<=high;j++)c.u16[base+(y0+j)*W+x0+x]=col;"
    text = replace_once(text, pixels,
                        "if(ranges&&low<=high){ranges[2*(x+1)]=y0+low;ranges[2*(x+1)+1]=y0+high;}"
                        + pixels)
    OUTPUT.write_bytes(text.encode("utf-8"))
    print(f"{OUTPUT}  ISO CRC32 {zlib.crc32(iso):08X}")


if __name__ == "__main__":
    build()
