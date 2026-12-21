/**
 * Pure TypeScript ISO/IEC 18004 QR Code encoder (Byte mode, Versions 1–10).
 * Supports Error Correction levels L, M, Q, H, Reed-Solomon GF(256),
 * optimal mask selection with all 4 penalty rules, and exact format/version bits.
 */

export type EccLevel = 'L' | 'M' | 'Q' | 'H';

export interface QrMatrix {
  size: number;
  version: number;
  modules: boolean[][];
}

// Format info ECC level bits: L=01, M=00, Q=11, H=10
const ECC_FORMAT_BITS: Record<EccLevel, number> = {
  L: 1,
  M: 0,
  Q: 3,
  H: 2,
};

// [ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data] for versions 1..10
type BlockSpec = [number, number, number, number, number];

const EC_TABLE: Record<EccLevel, BlockSpec[]> = {
  L: [
    [7, 1, 19, 0, 0],     // V1
    [10, 1, 34, 0, 0],    // V2
    [15, 1, 55, 0, 0],    // V3
    [20, 1, 80, 0, 0],    // V4
    [26, 1, 108, 0, 0],   // V5
    [18, 2, 68, 0, 0],    // V6
    [20, 2, 78, 0, 0],    // V7
    [24, 2, 97, 0, 0],    // V8
    [30, 2, 116, 0, 0],   // V9
    [18, 2, 68, 2, 69],   // V10
  ],
  M: [
    [10, 1, 16, 0, 0],    // V1
    [16, 1, 28, 0, 0],    // V2
    [26, 1, 44, 0, 0],    // V3
    [18, 2, 32, 0, 0],    // V4
    [24, 2, 43, 0, 0],    // V5
    [16, 4, 27, 0, 0],    // V6
    [18, 4, 31, 0, 0],    // V7
    [22, 2, 38, 2, 39],   // V8
    [22, 3, 36, 2, 37],   // V9
    [26, 4, 43, 1, 44],   // V10
  ],
  Q: [
    [13, 1, 13, 0, 0],    // V1
    [22, 1, 22, 0, 0],    // V2
    [18, 2, 17, 0, 0],    // V3
    [26, 2, 24, 0, 0],    // V4
    [18, 2, 15, 2, 16],   // V5
    [24, 4, 19, 0, 0],    // V6
    [18, 2, 14, 4, 15],   // V7
    [22, 4, 18, 2, 19],   // V8
    [20, 4, 16, 4, 17],   // V9
    [24, 6, 19, 2, 20],   // V10
  ],
  H: [
    [17, 1, 9, 0, 0],     // V1
    [28, 1, 16, 0, 0],    // V2
    [22, 2, 13, 0, 0],    // V3
    [16, 4, 9, 0, 0],     // V4
    [22, 2, 11, 2, 12],   // V5
    [28, 4, 15, 0, 0],    // V6
    [26, 4, 13, 1, 14],   // V7
    [26, 4, 14, 2, 15],   // V8
    [24, 4, 12, 4, 13],   // V9
    [28, 6, 15, 2, 16],   // V10
  ],
};

const ALIGNMENT_POSITIONS: number[][] = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

// GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function getDataCapacity(spec: BlockSpec): number {
  const [, g1b, g1d, g2b, g2d] = spec;
  return g1b * g1d + g2b * g2d;
}

function chooseVersion(byteLen: number, ecc: EccLevel): number {
  const specs = EC_TABLE[ecc];
  for (let v = 1; v <= specs.length; v++) {
    const countBits = v <= 9 ? 8 : 16;
    const totalBitsNeeded = 4 + countBits + byteLen * 8;
    const capacityBytes = getDataCapacity(specs[v - 1]);
    if (totalBitsNeeded <= capacityBytes * 8) {
      return v;
    }
  }
  throw new Error('Text is too long for QR code (max ~271 bytes at L level).');
}

function encodeDataCodewords(bytes: Uint8Array, version: number, ecc: EccLevel): Uint8Array {
  const spec = EC_TABLE[ecc][version - 1];
  const capacity = getDataCapacity(spec);
  const bits: number[] = [];

  const pushBits = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) {
      bits.push((value >>> i) & 1);
    }
  };

  // Mode indicator: Byte (0100)
  pushBits(0b0100, 4);
  // Character count
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  // Data bytes
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }
  // Terminator (up to 4 zeros)
  const totalBits = capacity * 8;
  const terminatorLen = Math.min(4, totalBits - bits.length);
  pushBits(0, terminatorLen);
  // Align to byte boundary
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }
  // Pad bytes 0xEC, 0x11
  const data = new Uint8Array(capacity);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let b = 0; b < 8; b++) {
      val = (val << 1) | bits[i + b];
    }
    data[byteIdx++] = val;
  }
  let padToggle = true;
  while (byteIdx < capacity) {
    data[byteIdx++] = padToggle ? 0xec : 0x11;
    padToggle = !padToggle;
  }
  return data;
}

function interleaveBlocks(data: Uint8Array, spec: BlockSpec): Uint8Array {
  const [ecPerBlock, g1b, g1d, g2b, g2d] = spec;
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;

  for (let i = 0; i < g1b; i++) {
    const blk = data.slice(offset, offset + g1d);
    offset += g1d;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeRemainder(blk, ecPerBlock));
  }
  for (let i = 0; i < g2b; i++) {
    const blk = data.slice(offset, offset + g2d);
    offset += g2d;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeRemainder(blk, ecPerBlock));
  }

  const maxDataLen = Math.max(g1d, g2d);
  const result: number[] = [];
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) result.push(blk[i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      result.push(ec[i]);
    }
  }
  return new Uint8Array(result);
}

function computeFormatBits(ecc: EccLevel, mask: number): number {
  const data = (ECC_FORMAT_BITS[ecc] << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x537 << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x1f25 << (i - 12);
    }
  }
  return (version << 12) | rem;
}

function placeFunctionPatterns(version: number) {
  const size = version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFunc = (r: number, c: number, val: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    modules[r][c] = val;
    isFunc[r][c] = true;
  };

  // Finder patterns + separators
  const drawFinder = (topR: number, leftC: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const inBounds = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const isDark =
          inBounds &&
          (r === 0 ||
            r === 6 ||
            c === 0 ||
            c === 6 ||
            (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFunc(topR + r, leftC + c, isDark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const pos = ALIGNMENT_POSITIONS[version - 1];
  for (const ar of pos) {
    for (const ac of pos) {
      const overlapsFinder =
        (ar <= 8 && ac <= 8) ||
        (ar <= 8 && ac >= size - 9) ||
        (ar >= size - 9 && ac <= 8);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(ar + dr, ac + dc, dark);
        }
      }
    }
  }

  // Dark module
  setFunc(size - 8, 8, true);

  // Reserve format info strips
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, false);
  }
  for (let i = 0; i < 7; i++) {
    setFunc(size - 1 - i, 8, false);
  }

  // Version info for v >= 7
  if (version >= 7) {
    const bits = computeVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(b, a, bit);
      setFunc(a, b, bit);
    }
  }

  return { size, modules, isFunc };
}

function drawFormatBits(modules: boolean[][], ecc: EccLevel, mask: number) {
  const size = modules.length;
  const bits = computeFormatBits(ecc, mask);

  // First copy (top-left)
  for (let i = 0; i <= 5; i++) modules[i][8] = ((bits >>> i) & 1) === 1;
  modules[7][8] = ((bits >>> 6) & 1) === 1;
  modules[8][8] = ((bits >>> 7) & 1) === 1;
  modules[8][7] = ((bits >>> 8) & 1) === 1;
  for (let i = 9; i < 15; i++) modules[8][14 - i] = ((bits >>> i) & 1) === 1;

  // Second copy (top-right and bottom-left)
  for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = ((bits >>> i) & 1) === 1;
  for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = ((bits >>> i) & 1) === 1;
  modules[size - 8][8] = true; // dark module
}

function placeDataModules(
  modules: boolean[][],
  isFunc: boolean[][],
  codewords: Uint8Array
) {
  const size = modules.length;
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let cOff = 0; cOff < 2; cOff++) {
        const c = col - cOff;
        if (!isFunc[r][c]) {
          let dark = false;
          if (bitIdx < totalBits) {
            dark = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx++;
          }
          modules[r][c] = dark;
        }
      }
    }
    upward = !upward;
  }
}

function maskCondition(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function computePenalty(modules: boolean[][]): number {
  const size = modules.length;
  let penalty = 0;

  // Rule 1: runs of 5+ same color in rows and cols
  const scoreLine = (getter: (i: number) => boolean) => {
    let runColor = getter(0);
    let runLen = 1;
    for (let i = 1; i < size; i++) {
      const cur = getter(i);
      if (cur === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += runLen - 2;
        runColor = cur;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += runLen - 2;
  };
  for (let i = 0; i < size; i++) {
    scoreLine((j) => modules[i][j]);
    scoreLine((j) => modules[j][i]);
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = modules[r][c];
      if (
        modules[r][c + 1] === v &&
        modules[r + 1][c] === v &&
        modules[r + 1][c + 1] === v
      ) {
        penalty += 3;
      }
    }
  }

  // Rule 3: finder-like pattern 1011101 with 4 light on either side
  const matchesPattern = (arr: boolean[], start: number) => {
    const p1 = [true, false, true, true, true, false, true, false, false, false, false];
    const p2 = [false, false, false, false, true, false, true, true, true, false, true];
    let m1 = true;
    let m2 = true;
    for (let k = 0; k < 11; k++) {
      if (arr[start + k] !== p1[k]) m1 = false;
      if (arr[start + k] !== p2[k]) m2 = false;
    }
    return m1 || m2;
  };
  for (let i = 0; i < size; i++) {
    const row = modules[i];
    const col = modules.map((r) => r[i]);
    for (let j = 0; j <= size - 11; j++) {
      if (matchesPattern(row, j)) penalty += 40;
      if (matchesPattern(col, j)) penalty += 40;
    }
  }

  // Rule 4: dark ratio balance
  let dark = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) dark++;
    }
  }
  const total = size * size;
  const k = Math.floor(Math.abs(dark * 20 - total * 10) / total);
  penalty += k * 10;

  return penalty;
}

export function encodeQr(text: string, ecc: EccLevel = 'M'): QrMatrix {
  const utf8 = new TextEncoder().encode(text || ' ');
  const version = chooseVersion(utf8.length, ecc);
  const spec = EC_TABLE[ecc][version - 1];
  const data = encodeDataCodewords(utf8, version, ecc);
  const interleaved = interleaveBlocks(data, spec);
  const { size, modules: baseModules, isFunc } = placeFunctionPatterns(version);
  placeDataModules(baseModules, isFunc, interleaved);

  let bestPenalty = Infinity;
  let bestModules: boolean[][] = baseModules;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = baseModules.map((row) => row.slice());
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && maskCondition(mask, r, c)) {
          candidate[r][c] = !candidate[r][c];
        }
      }
    }
    drawFormatBits(candidate, ecc, mask);
    const p = computePenalty(candidate);
    if (p < bestPenalty) {
      bestPenalty = p;
      bestModules = candidate;
    }
  }

  return { size, version, modules: bestModules };
}

export function renderQrToSvg(
  qr: QrMatrix,
  fg = '#111827',
  bg = '#FFFFFF',
  margin = 4
): string {
  const dim = qr.size + margin * 2;
  const paths: string[] = [];
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.modules[r][c]) {
        paths.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="${bg}"/><path d="${paths.join('')}" fill="${fg}"/></svg>`;
}
