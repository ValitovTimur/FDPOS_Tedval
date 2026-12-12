// Installed only for the project ISO. The R21 model handles the original
// CDC and disk profiles. Supply controller state for the new device profile,
// leaving the selector, guest session code and snapshot requests in the ROM.
{
  const init = 0x4006b6a4, exit = 0x4006b728, diskExit = 0x40069034, enableInterrupt = 0x4006c5ac;
  const deviceType = 0x42e68d1f, deviceMode = 5;
  const stockInit = p.hooks.get(init), stockDiskExit = p.hooks.get(diskExit);
  // The R21 memory checkpoint is already in its CDC profile. A fresh boot
  // of this ISO initializes the device type to zero before entering System.
  c.write(deviceType, 0, 1);
  p.hooks.set(diskExit, cpu => {
    stockDiskExit(cpu);
    c.write(deviceType, 0, 1);
  });
  p.hooks.set(init, cpu => {
    if (cpu.r[0] !== deviceMode) {
      const requested = cpu.r[0];
      stockInit(cpu);
      if (cpu.r[0] === 0) c.write(deviceType, requested, 1);
      return;
    }
    c.write(deviceType, deviceMode, 1);
    cpu.r[0] = 0;
    // The browser model has no physical bus. Keep the requested interrupt
    // mask for diagnostics until the guest closes its USB session.
    p.usbSnapshotInterrupts = 0;
    p.hooks.set(enableInterrupt, core => { p.usbSnapshotInterrupts |= core.r[0]; });
    p.hooks.set(exit, () => {
      c.write(deviceType, 0, 1);
      p.usbSnapshotInterrupts = 0;
      p.hooks.delete(exit);
      p.hooks.delete(enableInterrupt);
    });
  });
}
