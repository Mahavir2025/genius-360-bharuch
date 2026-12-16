import { randomInt } from "node:crypto";
import { deflateSync } from "node:zlib";
import voice from "./captcha-voice.json";

const glyphs = [
  ["01110", "11011", "11011", "11011", "11011", "11011", "01110"],
  ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
  ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
];

function pngChunk(type: string, data: Buffer) {
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length);
  chunk.write(type, 4, "ascii");
  data.copy(chunk, 8);
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, -4)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  chunk.writeUInt32BE((~crc) >>> 0, chunk.length - 4);
  return chunk;
}

export function captchaImage(code: string) {
  const width = 216;
  const height = 76;
  const stride = width + 1;
  const pixels = Buffer.alloc(stride * height, 250);
  for (let y = 0; y < height; y++) pixels[y * stride] = 0; // PNG scanline filter
  for (let speck = 0; speck < 220; speck++) {
    pixels[randomInt(height) * stride + 1 + randomInt(width)] = randomInt(155, 240);
  }
  for (let line = 0; line < 3; line++) {
    const offset = randomInt(13, height - 13);
    const phase = randomInt(0, 8);
    for (let x = 0; x < width; x++) {
      const y = offset + Math.round(7 * Math.sin(x / 20 + phase));
      pixels[y * stride + x + 1] = 167;
    }
  }
  Array.from(code).forEach((digit, index) => {
    const glyph = glyphs[Number(digit)];
    const x = 17 + index * 49 + randomInt(-3, 4);
    const y = randomInt(12, 21);
    const skew = randomInt(-7, 8);
    const ink = randomInt(15, 60);
    const scale = 7;
    glyph.forEach((row, gy) => {
      for (let dy = 0; dy < scale; dy++) {
        const py = gy * scale + dy;
        const shift = Math.round(skew * (py / (glyph.length * scale - 1) - 0.5));
        for (let gx = 0; gx < row.length; gx++) {
          if (row[gx] !== "1") continue;
          const start = (y + py) * stride + 1 + x + shift + gx * scale;
          pixels.fill(ink, start, start + scale);
        }
      }
    });
  });
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // Bit depth. Color type 0 encodes grayscale.
  const png = Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(pixels)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  return "data:image/png;base64," + png.toString("base64");
}

// The samples are unsigned 8-bit mono PCM, generated offline with eSpeak NG.
const spokenDigits = voice.audio.map((sample) => Buffer.from(sample, "base64"));

export function captchaAudio(code: string) {
  const rate = voice.sampleRate;
  const samples = Buffer.concat(Array.from(code).flatMap((digit, index) => {
    const source = spokenDigits[Number(digit)];
    const step = randomInt(94, 107) / 100;
    const spoken = Buffer.alloc(Math.floor(source.length / step));
    for (let i = 0; i < spoken.length; i++) spoken[i] = source[Math.floor(i * step)];
    const silence = Buffer.alloc(Math.round(rate * randomInt(index === 0 ? 110 : 310, index === 0 ? 181 : 481) / 1000), 128);
    return [silence, spoken];
  }));
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + samples.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16); // PCM format chunk size
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate, 28); // One byte per sample
  header.writeUInt16LE(1, 32); // Block alignment
  header.writeUInt16LE(8, 34);
  header.write("data", 36);
  header.writeUInt32LE(samples.length, 40);
  const padding = samples.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0);
  if (padding.length) header.writeUInt32LE(36 + samples.length + padding.length, 4);
  return "data:audio/wav;base64," + Buffer.concat([header, samples, padding]).toString("base64");
}
