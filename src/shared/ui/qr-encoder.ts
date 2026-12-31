/**
 * qr-encoder — Zero-dependency deterministic ISO/IEC 18004 Byte-mode QR matrix encoder.
 * Location: src/shared/ui/qr-encoder.ts
 *
 * Supports Error Correction Level M, Versions 1–6 (up to 106 UTF-8 bytes — plenty for
 * `http://192.168.178.123:3004/join/ABCD1234` and longer LAN URLs).
 * Pure TypeScript: zero React, zero DOM, zero external APIs or dependencies.
 */

export interface QrMatrix {
  readonly version: number;
  readonly size: number;
  readonly modules: readonly (readonly boolean[])[];
}

interface VersionSpec {
  readonly version: number;
  readonly dataCodewords: number;
  readonly ecPerBlock: number;
  readonly numBlocks: number;
  readonly alignmentCenters: readonly number[];
}

// ISO/IEC 18004 Table 9 — Error Correction Level M, Versions 1..6.
const VERSION_SPECS_M: readonly VersionSpec[] = Object.freeze([
  { version: 1, dataCodewords: 16, ecPerBlock: 10, numBlocks: 1, alignmentCenters: [] },
  { version: 2, dataCodewords: 28, ecPerBlock: 16, numBlocks: 1, alignmentCenters: [6, 18] },
  { version: 3, dataCodewords: 44, ecPerBlock: 26, numBlocks: 1, alignmentCenters: [6, 22] },
  { version: 4, dataCodewords: 64, ecPerBlock: 18, numBlocks: 2, alignmentCenters: [6, 26] },
  { version: 5, dataCodewords: 86, ecPerBlock: 24, numBlocks: 2, alignmentCenters: [6, 30] },
  { version: 6, dataCodewords: 108, ecPerBlock: 16, numBlocks: 4, alignmentCenters: [6, 34] },
]);

// GF(256) with primitive polynomial 0x11D (x^8 + x^4 + x^3 + x^2 + 1).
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
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255] ?? 0;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  const idx = (GF_LOG[a] ?? 0) + (GF_LOG[b] ?? 0);
  return GF_EXP[idx] ?? 0;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly: Uint8Array = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i] ?? 1;
    for (let j = 0; j < poly.length; j += 1) {
      const coef = poly[j] ?? 0;
      next[j] = (next[j] ?? 0) ^ coef;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(coef, root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: readonly number[], ecCount: number): number[] {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (const byte of data) {
    const factor = byte ^ (rem[0] ?? 0);
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let i = 0; i < ecCount; i += 1) {
        rem[i] = (rem[i] ?? 0) ^ gfMul(gen[i + 1] ?? 0, factor);
      }
    }
  }
  return Array.from(rem);
}

function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function selectVersion(byteLength: number): VersionSpec {
  // Byte mode overhead: 4-bit mode + 8-bit char count (versions 1..9) = 12 bits + 4-bit terminator -> 2 bytes.
  const needed = byteLength + 2;
  for (const spec of VERSION_SPECS_M) {
    if (needed <= spec.dataCodewords) return spec;
  }
  throw new Error(`QR payload exceeds supported Version 6-M limit (${byteLength} bytes).`);
}

function pushBits(bits: number[], value: number, count: number): void {
  for (let i = count - 1; i >= 0; i -= 1) {
    bits.push((value >>> i) & 1);
  }
}

function buildCodewords(bytes: Uint8Array, spec: VersionSpec): number[] {
  const bits: number[] = [];
  // Mode indicator: Byte = 0100.
  pushBits(bits, 0b0100, 4);
  pushBits(bits, bytes.length, 8);
  for (const b of bytes) {
    pushBits(bits, b, 8);
  }

  const maxBits = spec.dataCodewords * 8;
  const terminator = Math.min(4, maxBits - bits.length);
  pushBits(bits, 0, terminator);
  while (bits.length % 8 !== 0) bits.push(0);

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) {
      byte = (byte << 1) | (bits[i + j] ?? 0);
    }
    data.push(byte);
  }

  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (data.length < spec.dataCodewords) {
    data.push(pads[padIdx % 2] ?? 0xec);
    padIdx += 1;
  }

  const blockSize = Math.floor(spec.dataCodewords / spec.numBlocks);
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let offset = 0;
  for (let b = 0; b < spec.numBlocks; b += 1) {
    const slice = data.slice(offset, offset + blockSize);
    offset += blockSize;
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeEc(slice, spec.ecPerBlock));
  }

  const interleaved: number[] = [];
  for (let i = 0; i < blockSize; i += 1) {
    for (const block of dataBlocks) {
      if (i < block.length) interleaved.push(block[i] ?? 0);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const block of ecBlocks) {
      interleaved.push(block[i] ?? 0);
    }
  }
  return interleaved;
}

function createBoolGrid(size: number): boolean[][] {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => false));
}

function setModule(
  modules: boolean[][],
  isFunction: boolean[][],
  row: number,
  col: number,
  dark: boolean,
): void {
  const mRow = modules[row];
  const fRow = isFunction[row];
  if (!mRow || !fRow || col < 0 || col >= mRow.length) return;
  mRow[col] = dark;
  fRow[col] = true;
}

function drawFinderPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  centerRow: number,
  centerCol: number,
): void {
  const size = modules.length;
  for (let dr = -4; dr <= 4; dr += 1) {
    for (let dc = -4; dc <= 4; dc += 1) {
      const r = centerRow + dr;
      const c = centerCol + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      const dark = dist !== 2 && dist !== 4;
      setModule(modules, isFunction, r, c, dark);
    }
  }
}

function drawAlignmentPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  centerRow: number,
  centerCol: number,
): void {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      setModule(modules, isFunction, centerRow + dr, centerCol + dc, dist !== 1);
    }
  }
}

function computeFormatBits(mask: number): number {
  // Error Correction Level M = 00.
  const data = (0b00 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >>> i) & 1) {
      rem ^= 0b10100110111 << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function drawFormatBits(modules: boolean[][], isFunction: boolean[][], mask: number): void {
  const size = modules.length;
  const bits = computeFormatBits(mask);

  // Copy 1 (ISO/IEC 18004 Section 7.9): around top-left finder pattern.
  for (let i = 0; i <= 5; i += 1) {
    setModule(modules, isFunction, i, 8, ((bits >>> i) & 1) === 1);
  }
  setModule(modules, isFunction, 7, 8, ((bits >>> 6) & 1) === 1);
  setModule(modules, isFunction, 8, 8, ((bits >>> 7) & 1) === 1);
  setModule(modules, isFunction, 8, 7, ((bits >>> 8) & 1) === 1);
  for (let i = 9; i < 15; i += 1) {
    setModule(modules, isFunction, 8, 14 - i, ((bits >>> i) & 1) === 1);
  }

  // Copy 2 (ISO/IEC 18004 Section 7.9): top-right row 8 & bottom-left col 8.
  for (let i = 0; i < 8; i += 1) {
    setModule(modules, isFunction, 8, size - 1 - i, ((bits >>> i) & 1) === 1);
  }
  for (let i = 8; i < 15; i += 1) {
    setModule(modules, isFunction, size - 15 + i, 8, ((bits >>> i) & 1) === 1);
  }
  // Always-dark module (ISO/IEC 18004 Section 7.9).
  setModule(modules, isFunction, size - 8, 8, true);
}

function drawFunctionPatterns(
  modules: boolean[][],
  isFunction: boolean[][],
  spec: VersionSpec,
): void {
  const size = modules.length;
  for (let i = 0; i < size; i += 1) {
    setModule(modules, isFunction, 6, i, i % 2 === 0);
    setModule(modules, isFunction, i, 6, i % 2 === 0);
  }

  drawFinderPattern(modules, isFunction, 3, 3);
  drawFinderPattern(modules, isFunction, 3, size - 4);
  drawFinderPattern(modules, isFunction, size - 4, 3);

  const centers = spec.alignmentCenters;
  for (let i = 0; i < centers.length; i += 1) {
    for (let j = 0; j < centers.length; j += 1) {
      const isFinderCorner =
        (i === 0 && j === 0) ||
        (i === 0 && j === centers.length - 1) ||
        (i === centers.length - 1 && j === 0);
      if (isFinderCorner) continue;
      drawAlignmentPattern(modules, isFunction, centers[i] ?? 0, centers[j] ?? 0);
    }
  }

  drawFormatBits(modules, isFunction, 0);
}

function placeDataBits(
  modules: boolean[][],
  isFunction: boolean[][],
  codewords: readonly number[],
): void {
  const size = modules.length;
  const totalBits = codewords.length * 8;
  let bitIdx = 0;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size - 1 - vert : vert;
        if (isFunction[row]?.[col]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          const byte = codewords[bitIdx >>> 3] ?? 0;
          dark = ((byte >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx += 1;
        }
        const mRow = modules[row];
        if (mRow) mRow[col] = dark;
      }
    }
  }
}

function maskMatches(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function cloneAndApplyMask(
  base: readonly (readonly boolean[])[],
  isFunction: readonly (readonly boolean[])[],
  mask: number,
): boolean[][] {
  const size = base.length;
  const out = createBoolGrid(size);
  for (let r = 0; r < size; r += 1) {
    const outRow = out[r];
    const baseRow = base[r];
    const fnRow = isFunction[r];
    if (!outRow || !baseRow || !fnRow) continue;
    for (let c = 0; c < size; c += 1) {
      const dark = Boolean(baseRow[c]);
      outRow[c] = !fnRow[c] && maskMatches(mask, r, c) ? !dark : dark;
    }
  }
  return out;
}

function penaltyRun(line: readonly boolean[]): number {
  let score = 0;
  let runLen = 1;
  for (let i = 1; i < line.length; i += 1) {
    if (line[i] === line[i - 1]) {
      runLen += 1;
    } else {
      if (runLen >= 5) score += 3 + (runLen - 5);
      runLen = 1;
    }
  }
  if (runLen >= 5) score += 3 + (runLen - 5);
  return score;
}

function penaltyFinderRatio(line: readonly boolean[]): number {
  let score = 0;
  const n = line.length;
  for (let i = 0; i <= n - 7; i += 1) {
    const match =
      line[i] &&
      !line[i + 1] &&
      line[i + 2] &&
      line[i + 3] &&
      line[i + 4] &&
      !line[i + 5] &&
      line[i + 6];
    if (!match) continue;
    const beforeLight =
      (i < 4) ||
      (!line[i - 1] && !line[i - 2] && !line[i - 3] && !line[i - 4]);
    const afterLight =
      (i + 11 > n) ||
      (!line[i + 7] && !line[i + 8] && !line[i + 9] && !line[i + 10]);
    if (beforeLight || afterLight) score += 40;
  }
  return score;
}

function scorePenalty(modules: readonly (readonly boolean[])[]): number {
  const size = modules.length;
  let score = 0;
  let darkCount = 0;

  for (let r = 0; r < size; r += 1) {
    const row = modules[r] ?? [];
    score += penaltyRun(row);
    score += penaltyFinderRatio(row);
    for (let c = 0; c < size; c += 1) {
      if (row[c]) darkCount += 1;
      if (r < size - 1 && c < size - 1) {
        const tl = Boolean(modules[r]?.[c]);
        if (
          tl === Boolean(modules[r]?.[c + 1]) &&
          tl === Boolean(modules[r + 1]?.[c]) &&
          tl === Boolean(modules[r + 1]?.[c + 1])
        ) {
          score += 3;
        }
      }
    }
  }

  for (let c = 0; c < size; c += 1) {
    const col: boolean[] = [];
    for (let r = 0; r < size; r += 1) {
      col.push(Boolean(modules[r]?.[c]));
    }
    score += penaltyRun(col);
    score += penaltyFinderRatio(col);
  }

  const total = size * size;
  const k = Math.floor(Math.abs(darkCount * 20 - total * 10) / total);
  score += Math.max(0, k - 1) * 10;
  return score;
}

export function encodeQrMatrix(text: string): QrMatrix {
  const bytes = encodeUtf8(text);
  const spec = selectVersion(bytes.length);
  const size = spec.version * 4 + 17;
  const modules = createBoolGrid(size);
  const isFunction = createBoolGrid(size);

  drawFunctionPatterns(modules, isFunction, spec);
  const codewords = buildCodewords(bytes, spec);
  placeDataBits(modules, isFunction, codewords);

  let bestMask = 0;
  let bestScore = Infinity;
  let bestGrid = modules;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = cloneAndApplyMask(modules, isFunction, mask);
    const fnCopy = isFunction.map((row) => [...row]);
    drawFormatBits(candidate, fnCopy, mask);
    const penalty = scorePenalty(candidate);
    if (penalty < bestScore) {
      bestScore = penalty;
      bestMask = mask;
      bestGrid = candidate;
    }
  }

  const finalFn = isFunction.map((row) => [...row]);
  drawFormatBits(bestGrid, finalFn, bestMask);

  return {
    version: spec.version,
    size,
    modules: bestGrid,
  };
}
