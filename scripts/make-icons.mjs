// Generates PWA icons (barbell on dark background) as PNGs using only Node built-ins.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const BG = [11, 15, 20];
const BAR = [200, 208, 216];
const PLATE = [245, 165, 36];

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** Rounded-rectangle hit test in unit coordinates (0..1). */
function inRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

// Shapes kept inside the central 70% so the icon survives maskable cropping.
const shapes = [
  { c: BAR, r: [0.16, 0.48, 0.84, 0.52, 0.01] }, // bar
  { c: PLATE, r: [0.24, 0.3, 0.31, 0.7, 0.02] }, // big plates
  { c: PLATE, r: [0.69, 0.3, 0.76, 0.7, 0.02] },
  { c: PLATE, r: [0.32, 0.36, 0.37, 0.64, 0.015] }, // small plates
  { c: PLATE, r: [0.63, 0.36, 0.68, 0.64, 0.015] },
  { c: BAR, r: [0.38, 0.455, 0.41, 0.545, 0.008] }, // collars
  { c: BAR, r: [0.59, 0.455, 0.62, 0.545, 0.008] },
];

function render(size) {
  const SS = 3; // supersampling
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let py = 0; py < size; py++) {
    raw[py * (size * 3 + 1)] = 0;
    for (let px = 0; px < size; px++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) / size;
          const y = (py + (sy + 0.5) / SS) / size;
          let col = BG;
          for (const s of shapes) if (inRect(x, y, ...s.r)) col = s.c;
          acc[0] += col[0];
          acc[1] += col[1];
          acc[2] += col[2];
        }
      const o = py * (size * 3 + 1) + 1 + px * 3;
      for (let i = 0; i < 3; i++) raw[o + i] = Math.round(acc[i] / (SS * SS));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icons', { recursive: true });
for (const [name, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
]) {
  writeFileSync(`public/icons/${name}`, render(size));
  console.log('wrote', name);
}

writeFileSync(
  'public/icons/favicon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="#0b0f14"/><rect x="16" y="48" width="68" height="4" rx="1" fill="#c8d0d8"/><rect x="24" y="30" width="7" height="40" rx="2" fill="#f5a524"/><rect x="69" y="30" width="7" height="40" rx="2" fill="#f5a524"/><rect x="32" y="36" width="5" height="28" rx="1.5" fill="#f5a524"/><rect x="63" y="36" width="5" height="28" rx="1.5" fill="#f5a524"/></svg>\n`,
);
console.log('wrote favicon.svg');
