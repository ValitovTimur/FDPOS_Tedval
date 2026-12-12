export const WIDTH = 1022;
export const HEIGHT = 600;
export const FRAME_BYTES = WIDTH * HEIGHT * 2;
const fiveBit = Uint8Array.from({ length: 32 }, (_, i) => Math.round(i * 255 / 31));
const sixBit = Uint8Array.from({ length: 64 }, (_, i) => Math.round(i * 255 / 63));

// Packets describe 1–128 successive pixels in raster order and may span rows.
export function decodeRle565(payload) {
  const frame = new Uint8Array(FRAME_BYTES);
  let src = 0, dest = 0;
  while (src < payload.length) {
    const header = payload[src++];
    const count = (header & 127) + 1;
    const repeated = (header & 128) !== 0;
    const bytes = 2 * count;
    if (dest + bytes > frame.length || src + (repeated ? 2 : bytes) > payload.length) {
      throw new Error("Invalid lossless RGB565 packet.");
    }
    if (repeated) {
      const lo = payload[src++], hi = payload[src++];
      const end = dest + bytes;
      while (dest < end) {
        frame[dest++] = lo;
        frame[dest++] = hi;
      }
    } else {
      frame.set(payload.subarray(src, src + bytes), dest);
      src += bytes;
      dest += bytes;
    }
  }
  if (dest !== frame.length) throw new Error("Incomplete lossless RGB565 frame.");
  return frame;
}

export function toImageData(frame, image = new ImageData(WIDTH, HEIGHT)) {
  if (!(frame instanceof Uint8Array) || frame.byteLength !== FRAME_BYTES) {
    throw new Error("The oscilloscope returned an incomplete RGB565 frame.");
  }
  for (let src = 0, dest = 0; src < frame.length; src += 2, dest += 4) {
    const pixel = frame[src] | (frame[src + 1] << 8);
    image.data[dest] = fiveBit[pixel >>> 11];
    image.data[dest + 1] = sixBit[(pixel >>> 5) & 63];
    image.data[dest + 2] = fiveBit[pixel & 31];
    image.data[dest + 3] = 255;
  }
  return image;
}
