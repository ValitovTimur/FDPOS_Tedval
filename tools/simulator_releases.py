"""Adapt the patched local simulator to the published release collection."""
import json
from pathlib import Path


def install_selector(text, published_firmwares):
    """Install on the hosted copy only. The first release is already embedded."""
    tools = Path(__file__).parent

    def replace(old, new):
        nonlocal text
        if text.count(old) != 1:
            raise ValueError(f"Unexpected simulator template at {old!r}")
        text = text.replace(old, new)

    # Each navigation boots a new worker. Only the historical images need
    # a transfer. They are verified in the page before we launch the worker.
    records = json.dumps(published_firmwares, separators=(",", ":")).replace("<", "\\u003c")
    ui = (tools / "simulator-releases.js").read_text(encoding="utf-8")
    style = (tools / "simulator-releases.css").read_text(encoding="utf-8")
    replace("</style></head>", "\n" + style + "\n</style></head>")
    replace("byId('usbFile').hidden=!msg.layers.includes(32);", "")
    replace("byId('diag').textContent=[!hasBin?tr('noBin'):binName?tr('external')+' · '+binName:tr('bundled'),"
            "...(hasBin?['DPC1 ABI 3','CRC32 '+crc]:[]),", "byId('diag').textContent=[")
    replace("const profileKey = 'FDPOS_Tedval.20250619.config';",
            f"const publishedFirmwares = {records};\n" + ui +
            "\nconst profileKey = 'FDPOS_Tedval.20250619.config.' + selectedRelease.crc32;")
    replace("try{startWorker();}catch(e){note('fail',true,e.message);}", "bootRelease();")
    replace("function startWorker(){", "function startWorker(data){")
    replace("worker.postMessage({type:'init',lang:language,profiles:readProfiles(),",
            "worker.postMessage({type:'init',lang:language,profiles:readProfiles(),"
            "data,name:selectedRelease.file,storageId:selectedRelease.crc32,")
    replace("get('sd')!=='0'});", "get('sd')!=='0'},data?[data]:[]);")
    replace("if(msg.type==='init'){ profileRecords=msg.profiles||{}; if(msg.sd)projectSD=new ProjectSD(); }",
            """if(msg.type==='init'){
          if(msg.data)selectedIso=new Uint8Array(msg.data);
          isoName=msg.name;
          profileRecords=msg.profiles||{};
          if(msg.sd)projectSD=new ProjectSD(msg.storageId);
        }""")

    # Private working space for manual Open ISO / PC BIN loads. A rejected
    # image leaves the previous panel and its profile/SD handles in service.
    replace("class ProjectSD {\n  constructor() {",
            "class ProjectSD {\n  constructor(storageId) {\n    this.storageId=storageId;")
    replace("if (this.opened) return;", "if (this.opened || !this.storageId) return;")
    replace("indexedDB.open('FDPOS_Tedval.20250619.SD', 1)",
            "indexedDB.open('FDPOS_Tedval.20250619.SD.' + this.storageId, 1)")
    replace("let profileRecords = {};", "let profileRecords = {}, privateSession = false;")
    replace("if (Object.keys(changed).length) postMessage(",
            "if (!privateSession && Object.keys(changed).length) postMessage(")
    replace("const next=await buildPanel(image,candidate,!!name);", """let next;
        if(msg.type==='iso'||msg.type==='bin'){
          const previousSD=projectSD,previousProfiles=profileRecords;
          projectSD=previousSD?new ProjectSD():null;
          profileRecords={};
          try{
            next=await buildPanel(image,candidate,!!name);
            privateSession=true;
          }catch(error){
            projectSD=previousSD;
            profileRecords=previousProfiles;
            throw error;
          }
        }else next=await buildPanel(image,candidate,!!name);""")

    # Restore the selected published ISO rather than booting the upstream
    # R21 ISO / PC BIN pair. Reset still restarts the running instrument.
    replace("byId('restore').onclick=()=>{if(begin('restore','restoring'))worker.postMessage({type:'restore'});};",
            "byId('restore').onclick=()=>location.reload();")
    replace("if(msg.operation==='init')URL.revokeObjectURL(url);",
            """if(msg.operation==='init'){
        URL.revokeObjectURL(url);
        if(msg.isoCRC!==selectedRelease.crc32){
          worker.terminate();
          note('wrongRelease',true,selectedRelease.version);
          return;
        }
      }
      if(msg.operation==='iso'||msg.operation==='bin')localImage=true;""")
    replace("statusLine.classList.toggle('error',error);",
            "statusLine.classList.toggle('error',error);\n  renderRelease();")
    replace("function availability(){", "function availability(){\n  renderRelease();")
    return text
