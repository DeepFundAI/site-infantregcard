// Zero-dependency ISO/IEC 18004 QR Code Generator (Byte Mode, ECC Level M, Versions 1..10)
// Emits exact boolean module matrix for pure-vector DeviceCMYK PDF & 1:1 SVG rendering (§1130.8(e))

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

export function rsEncode(data, ecLen) {
  const gen = rsGenerator(ecLen);
  const rem = new Uint8Array(ecLen);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    for (let i = 0; i < ecLen; i += 1) rem[i] ^= gfMul(gen[i + 1], factor);
  }
  return Array.from(rem);
}

// Version specs for ECC Level M: [version, totalDataBytes, ecPerBlock, blocksG1, dataG1, blocksG2, dataG2, alignCoords]
const VERSION_M = [
  null,
  [1, 16, 10, 1, 16, 0, 0, []],
  [2, 28, 16, 1, 28, 0, 0, [6, 18]],
  [3, 44, 26, 1, 44, 0, 0, [6, 22]],
  [4, 64, 18, 2, 32, 0, 0, [6, 26]],
  [5, 86, 24, 2, 43, 0, 0, [6, 30]],
  [6, 108, 16, 4, 27, 0, 0, [6, 34]],
  [7, 124, 18, 4, 31, 0, 0, [6, 22, 38]],
  [8, 154, 22, 2, 38, 2, 39, [6, 24, 42]],
  [9, 182, 22, 3, 36, 2, 37, [6, 26, 46]],
  [10, 216, 26, 4, 43, 1, 44, [6, 28, 50]]
];

function bchFormat(mask) {
  const data = mask & 0x07; // ECC M = 0b00
  let rem = data << 10;
  for (let i = 4; i >= 0; i -= 1) if ((rem >> (i + 10)) & 1) rem ^= 0x537 << i;
  return ((data << 10) | rem) ^ 0x5412;
}

function bchVersion(ver) {
  let rem = ver << 12;
  for (let i = 5; i >= 0; i -= 1) if ((rem >> (i + 12)) & 1) rem ^= 0x1f25 << i;
  return (ver << 12) | rem;
}

function buildCodewords(bytes, spec) {
  const [ver, totalData, ecLen, b1, d1, b2, d2] = spec;
  const bits = [];
  const pushBits = (val, n) => { for (let i = n - 1; i >= 0; i -= 1) bits.push((val >> i) & 1); };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);
  const capBits = totalData * 8;
  for (let i = 0; i < 4 && bits.length < capBits; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j += 1) v = (v << 1) | bits[i + j];
    data.push(v);
  }
  const pads = [0xec, 0x11];
  for (let p = 0; data.length < totalData; p += 1) data.push(pads[p & 1]);

  const dataBlocks = [], ecBlocks = [];
  let off = 0;
  for (let i = 0; i < b1; i += 1) { const blk = data.slice(off, off + d1); off += d1; dataBlocks.push(blk); ecBlocks.push(rsEncode(blk, ecLen)); }
  for (let i = 0; i < b2; i += 1) { const blk = data.slice(off, off + d2); off += d2; dataBlocks.push(blk); ecBlocks.push(rsEncode(blk, ecLen)); }

  const out = [];
  const maxD = Math.max(d1, d2);
  for (let i = 0; i < maxD; i += 1) for (const blk of dataBlocks) if (i < blk.length) out.push(blk[i]);
  for (let i = 0; i < ecLen; i += 1) for (const blk of ecBlocks) out.push(blk[i]);
  return out;
}

export function generateQrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(String(text || '')));
  let spec = null;
  for (let v = 1; v <= 10; v += 1) {
    const hdrBits = 4 + (v <= 9 ? 8 : 16);
    if (bytes.length * 8 + hdrBits <= VERSION_M[v][1] * 8) { spec = VERSION_M[v]; break; }
  }
  if (!spec) throw new Error('QR payload exceeds Version 10 ECC-M capacity (213 bytes).');
  const ver = spec[0];
  const size = ver * 4 + 17;
  const mod = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
  const setF = (r, c, v) => { if (r >= 0 && r < size && c >= 0 && c < size) { mod[r][c] = v ? 1 : 0; isFunc[r][c] = 1; } };

  const drawFinder = (r0, c0) => {
    for (let r = -1; r <= 7; r += 1) for (let c = -1; c <= 7; c += 1) {
      const dark = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
      setF(r0 + r, c0 + c, dark);
    }
  };
  drawFinder(0, 0); drawFinder(0, size - 7); drawFinder(size - 7, 0);
  for (let i = 8; i < size - 8; i += 1) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
  const align = spec[7];
  for (const ar of align) for (const ac of align) {
    if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
    for (let r = -2; r <= 2; r += 1) for (let c = -2; c <= 2; c += 1) setF(ar + r, ac + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  }
  // Reserve format & version areas, then lock ISO dark module at (size - 8, 8)
  for (let i = 0; i <= 8; i += 1) { if (i !== 6) { setF(8, i, 0); setF(i, 8, 0); } }
  for (let i = 0; i < 8; i += 1) setF(8, size - 1 - i, 0);
  for (let i = 0; i < 7; i += 1) setF(size - 1 - i, 8, 0);
  setF(size - 8, 8, 1);
  if (ver >= 7) {
    const vb = bchVersion(ver);
    for (let i = 0; i < 18; i += 1) {
      const bit = (vb >> i) & 1;
      const r = Math.floor(i / 3), c = size - 11 + (i % 3);
      setF(r, c, bit); setF(c, r, bit);
    }
  }

  const cw = buildCodewords(bytes, spec);
  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let v = 0; v < size; v += 1) {
      const r = upward ? size - 1 - v : v;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (isFunc[r][c]) continue;
        const b = bitIdx < cw.length * 8 ? (cw[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1 : 0;
        bitIdx += 1;
        mod[r][c] = b ^ (((r + c) % 2 === 0) ? 1 : 0); // Mask 0
      }
    }
  }
  const fmt = bchFormat(0);
  const fCoords1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  for (let i = 0; i < 15; i += 1) {
    const bit = (fmt >> (14 - i)) & 1;
    mod[fCoords1[i][0]][fCoords1[i][1]] = bit;
    if (i < 7) mod[size - 1 - i][8] = bit;
    else mod[8][size - 15 + i] = bit;
  }
  return { version: ver, size, modules: mod.map((row) => Array.from(row, (v) => v === 1)) };
}
