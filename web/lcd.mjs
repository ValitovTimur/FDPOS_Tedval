export const WIDTH = 1022;
export const HEIGHT = 600;
export const FRAME_BYTES = WIDTH * HEIGHT * 2;
const fiveBit = Uint8Array.from({ length: 32 }, (_, i) => Math.round(i * 255 / 31));
const sixBit = Uint8Array.from({ length: 64 }, (_, i) => Math.round(i * 255 / 63));

export function toImageData(frame) {
  if (!(frame instanceof Uint8Array) || frame.byteLength !== FRAME_BYTES) {
    throw new Error("The oscilloscope returned an incomplete RGB565 frame.");
  }
  const image = new ImageData(WIDTH, HEIGHT);
  for (let src = 0, dest = 0; src < frame.length; src += 2, dest += 4) {
    const pixel = frame[src] | (frame[src + 1] << 8);
    image.data[dest] = fiveBit[pixel >>> 11];
    image.data[dest + 1] = sixBit[(pixel >>> 5) & 63];
    image.data[dest + 2] = fiveBit[pixel & 31];
    image.data[dest + 3] = 255;
  }
  return image;
}
