// Sparse SD card at the FatFs disk I/O boundary. Directories, allocation,
// capture files and their contents are produced exclusively by the guest.
class ProjectSD {
  constructor() {
    this.sectors = new Map();
    this.pending = new Map();
    this.zero = new Uint8Array(512);
    this.count = 131072; // 64 MiB
  }
  async open() {
    // A worker survives the instrument Reset; IndexedDB also survives a page reload.
    if (this.opened) return;
    this.opened = true;
    try {
      this.db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('FDPOS_Tedval.20250619.SD', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('sectors');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } catch { return; } // Restricted browser: the card remains usable for this session.
    await new Promise((resolve, reject) => {
      const tx = this.db.transaction('sectors');
      const request = tx.objectStore('sectors').openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        this.sectors.set(cursor.key, cursor.value);
        cursor.continue();
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }
  transfer(cpu, write) {
    const [drive, pointer, start, count] = cpu.r;
    if (drive !== 0 || !count || start + count > this.count) return 4;
    const pos = cpu.offset(pointer, 512 * count);
    for (let i = 0; i < count; ++i) {
      const sector = start + i;
      const offset = pos + 512 * i;
      if (write) {
        const block = cpu.u8.subarray(offset, offset + 512);
        this.pending.set(sector, block.some(byte => byte !== 0) ? block.slice() : null);
      } else {
        const block = this.pending.has(sector) ? this.pending.get(sector) : this.sectors.get(sector);
        cpu.u8.set(block || this.zero, offset);
      }
    }
    return 0;
  }
  async commit() {
    if (!this.pending.size) return;
    if (this.db) {
      await new Promise((resolve, reject) => {
        const tx = this.db.transaction('sectors','readwrite');
        const store = tx.objectStore('sectors');
        for (const [sector, block] of this.pending) {
          if (block) store.put(block,sector); else store.delete(sector);
        }
        tx.oncomplete = resolve;
        tx.onabort = tx.onerror = () => reject(tx.error || Error('Virtual SD write failed'));
      });
    }
    for (const [sector, block] of this.pending) {
      if (block) this.sectors.set(sector,block); else this.sectors.delete(sector);
    }
    this.pending.clear();
  }
  async mount(panel) {
    await this.open();
    const c = panel.cpu, r = c.r;
    panel.hooks.set(0x40049c38, () => { r[0] = r[0] === 0 ? 0 : 1; }); // initialize
    panel.hooks.set(0x40049c78, () => { r[0] = this.transfer(c,false); });
    panel.hooks.set(0x40049ce8, () => { r[0] = this.transfer(c,true); });
    panel.hooks.set(0x40049d68, () => {
      const [drive,cmd,ptr] = r;
      if (drive || cmd > 3) { r[0] = 4; return; }
      if (cmd === 1) c.write(ptr,this.count);
      if (cmd === 2) c.write(ptr,512,2);
      if (cmd === 3) c.write(ptr,1);
      r[0] = 0;
    });
    // The F1C/R11 reads zeros at address 0. Capture directory initialization
    // uses copy_u16(dst, 0, count) to clear its record table.
    const copy = panel.hooks.get(0x40035728);
    panel.hooks.set(0x40035728, () => {
      if (r[1] !== 0 || !r[2]) { copy(c); return; }
      const n = r[2], base = c.offset(r[0],2*n);
      c.u8.fill(0,base,base+2*n);
      r[0] += 2*n; r[1] = 2*n; r[2] = r[3] = 0;
      c.z = c.c = true; c.n = c.v = false;
    });
    if (!this.sectors.size) {
      if (c.run(0x40049bb4)) throw Error('Virtual SD format failed');
      await this.commit();
    }
    if (c.run(0x40049b80)) throw Error('Virtual SD mount failed');
    // Restore the instrument's selected capture before generator playback.
    c.run(0x4004d164);
    await this.commit();
    panel.card = this;
  }
}
let projectSD;
