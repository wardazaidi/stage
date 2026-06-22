/**
 * Génère public/favicon.ico (16×16) aligné sur public/favicon.svg (#0f172a / #2dd4bf).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.join(__dirname, '..', 'public', 'favicon.ico');

const W = 16;
const H = 16;

/** @returns {boolean} pixel opaque dans la zone logo */
function isLogoPixel(x, y) {
  if (x < 4 || x > 13 || y < 4 || y > 12) return false;
  if (x <= 8 && y >= 4 && y <= 12) return true;
  if (x >= 11 && y >= 4 && y <= 8) return true;
  if (x >= 11 && y >= 12 && y <= 13) return true;
  if (y === 13 && x >= 4) return true;
  return false;
}

function bgra(x, y) {
  const logo = isLogoPixel(x, y);
  if (logo) return [0xbf, 0xd4, 0x2d, 0xff]; // #2dd4bf BGRA
  return [0x1a, 0x17, 0x0f, 0xff]; // #0f172a BGRA
}

const xor = Buffer.alloc(W * H * 4);
for (let y = H - 1; y >= 0; y--) {
  for (let x = 0; x < W; x++) {
    const [b, g, r, a] = bgra(x, y);
    const o = ((H - 1 - y) * W + x) * 4;
    xor[o] = b;
    xor[o + 1] = g;
    xor[o + 2] = r;
    xor[o + 3] = a;
  }
}

const andRowBytes = Math.ceil(W / 32) * 4;
const andMask = Buffer.alloc(andRowBytes * H, 0);
const imageSize = 40 + xor.length + andMask.length;

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);

const entry = Buffer.alloc(16);
entry[0] = W;
entry[1] = H;
entry[2] = 0;
entry[3] = 0;
entry[4] = 1;
entry[5] = 0;
entry[6] = 32;
entry[7] = 0;
entry.writeUInt32LE(imageSize, 8);
entry.writeUInt32LE(22, 12);

const dib = Buffer.alloc(40);
dib.writeUInt32LE(40, 0);
dib.writeInt32LE(W, 4);
dib.writeInt32LE(H * 2, 8);
dib.writeUInt16LE(1, 12);
dib.writeUInt16LE(32, 14);
dib.writeUInt32LE(0, 16);
dib.writeUInt32LE(xor.length + andMask.length, 20);

const ico = Buffer.concat([header, entry, dib, xor, andMask]);
fs.writeFileSync(outPath, ico);
console.log('Written', outPath, '(' + ico.length + ' bytes)');
