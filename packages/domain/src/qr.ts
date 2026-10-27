// QR Code encoder written from scratch for the customer-ordering QR (scan to order).
// Scope: byte mode (UTF-8), error correction level M, versions 1-15, all 8 masks scored
// with the standard penalty rules (ISO/IEC 18004). No runtime dependencies.

type Grid = boolean[][];

const MAX_VERSION = 15;
// Level M, indexed by version (index 0 unused).
const ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24];
const BLOCK_COUNT = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10];
const EC_LEVEL_M_BITS = 0b00;
const PAD_BYTES = [0xec, 0x11];

const sideLength = (version: number): number => version * 4 + 17;

/** Total codewords (data + ECC) a version can hold, derived from its module budget. */
function totalCodewords(version: number): number {
  let modules = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const align = Math.floor(version / 7) + 2;
    modules -= (25 * align - 10) * align - 55;
    if (version >= 7) modules -= 36;
  }
  return Math.floor(modules / 8);
}

const dataCodewords = (version: number): number =>
  totalCodewords(version) - ECC_PER_BLOCK[version] * BLOCK_COUNT[version];

/** Center coordinates of alignment patterns (same list for rows and columns). */
function alignmentCenters(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const last = sideLength(version) - 7;
  const tail = Array.from({ length: count - 1 }, (_, k) => last - (count - 2 - k) * step);
  return [6, ...tail];
}

// ---------- Reed-Solomon over GF(256), primitive polynomial 0x11D ----------

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let value = 1;
  for (let power = 0; power < 255; power++) {
    GF_EXP[power] = value;
    GF_LOG[value] = power;
    value <<= 1;
    if (value & 0x100) value ^= 0x11d;
  }
  for (let power = 255; power < 512; power++) GF_EXP[power] = GF_EXP[power - 255];
})();

const gfMul = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

/** Generator polynomial coefficients (highest degree first, leading 1 omitted). */
function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let root = 0; root < degree; root++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    poly.forEach((coef, k) => {
      next[k] ^= coef;
      next[k + 1] ^= gfMul(coef, GF_EXP[root]);
    });
    poly = next;
  }
  return poly.slice(1);
}

function rsRemainder(data: readonly number[], generator: readonly number[]): number[] {
  const rem = new Array<number>(generator.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.shift();
    rem.push(0);
    generator.forEach((coef, k) => { rem[k] ^= gfMul(coef, factor); });
  }
  return rem;
}

// ---------- Data encoding ----------

function chooseVersion(byteLength: number): number {
  for (let version = 1; version <= MAX_VERSION; version++) {
    const countBits = version <= 9 ? 8 : 16;
    if (byteLength < 1 << countBits && 4 + countBits + byteLength * 8 <= dataCodewords(version) * 8) return version;
  }
  throw new Error('qr_too_long');
}

function encodeData(bytes: Uint8Array, version: number): number[] {
  const capacityBits = dataCodewords(version) * 8;
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let k = length - 1; k >= 0; k--) bits.push((value >>> k) & 1);
  };
  push(0b0100, 4); // byte mode indicator
  push(bytes.length, version <= 9 ? 8 : 16);
  bytes.forEach((byte) => push(byte, 8));
  push(0, Math.min(4, capacityBits - bits.length)); // terminator
  push(0, (8 - (bits.length % 8)) % 8);
  const codewords: number[] = [];
  for (let k = 0; k < bits.length; k += 8) codewords.push(bits.slice(k, k + 8).reduce((acc, bit) => (acc << 1) | bit, 0));
  for (let k = 0; codewords.length < capacityBits / 8; k++) codewords.push(PAD_BYTES[k % 2]);
  return codewords;
}

/** Split into blocks, append ECC to each, then interleave column-wise. */
function addEccAndInterleave(data: readonly number[], version: number): number[] {
  const blocks = BLOCK_COUNT[version];
  const eccLen = ECC_PER_BLOCK[version];
  const shortLen = Math.floor(totalCodewords(version) / blocks) - eccLen;
  const longBlocks = data.length - shortLen * blocks; // these carry one extra data byte
  const generator = rsGenerator(eccLen);
  const dataBlocks: number[][] = [];
  let offset = 0;
  for (let b = 0; b < blocks; b++) {
    const len = shortLen + (b >= blocks - longBlocks ? 1 : 0);
    dataBlocks.push(data.slice(offset, offset + len));
    offset += len;
  }
  const eccBlocks = dataBlocks.map((block) => rsRemainder(block, generator));
  const out: number[] = [];
  for (let k = 0; k <= shortLen; k++) dataBlocks.forEach((block) => { if (k < block.length) out.push(block[k]); });
  for (let k = 0; k < eccLen; k++) eccBlocks.forEach((block) => out.push(block[k]));
  return out;
}

// ---------- Matrix construction ----------

class QrSymbol {
  readonly size: number;
  readonly dark: Grid;
  readonly reserved: Grid;

  constructor(readonly version: number) {
    this.size = sideLength(version);
    this.dark = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false));
    this.reserved = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false));
  }

  setFn(row: number, col: number, isDark: boolean): void {
    this.dark[row][col] = isDark;
    this.reserved[row][col] = true;
  }

  drawFunctionPatterns(): void {
    const n = this.size;
    for (let k = 0; k < n; k++) {
      this.setFn(6, k, k % 2 === 0);
      this.setFn(k, 6, k % 2 === 0);
    }
    this.drawFinder(3, 3);
    this.drawFinder(3, n - 4);
    this.drawFinder(n - 4, 3);
    const centers = alignmentCenters(this.version);
    const last = centers.length - 1;
    centers.forEach((r, i) => centers.forEach((c, j) => {
      const overlapsFinder = (i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0);
      if (!overlapsFinder) this.drawAlignment(r, c);
    }));
    this.drawFormatBits(0); // reserve the area; real bits written after masking
    this.drawVersionBits();
  }

  /** 7x7 finder plus its 1-module light separator, clipped at the edges. */
  private drawFinder(centerRow: number, centerCol: number): void {
    for (let dr = -4; dr <= 4; dr++) {
      for (let dc = -4; dc <= 4; dc++) {
        const r = centerRow + dr;
        const c = centerCol + dc;
        if (r < 0 || c < 0 || r >= this.size || c >= this.size) continue;
        const ring = Math.max(Math.abs(dr), Math.abs(dc));
        this.setFn(r, c, ring !== 2 && ring !== 4);
      }
    }
  }

  private drawAlignment(centerRow: number, centerCol: number): void {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) this.setFn(centerRow + dr, centerCol + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
  }

  drawFormatBits(mask: number): void {
    const payload = (EC_LEVEL_M_BITS << 3) | mask;
    let rem = payload;
    for (let k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((payload << 10) | rem) ^ 0x5412;
    const bit = (k: number) => ((bits >>> k) & 1) === 1;
    const n = this.size;
    // Copy 1 around the top-left finder.
    for (let k = 0; k <= 5; k++) this.setFn(k, 8, bit(k));
    this.setFn(7, 8, bit(6));
    this.setFn(8, 8, bit(7));
    this.setFn(8, 7, bit(8));
    for (let k = 9; k < 15; k++) this.setFn(8, 14 - k, bit(k));
    // Copy 2 split between the top-right and bottom-left finders.
    for (let k = 0; k < 8; k++) this.setFn(8, n - 1 - k, bit(k));
    for (let k = 8; k < 15; k++) this.setFn(n - 15 + k, 8, bit(k));
    this.setFn(n - 8, 8, true); // the always-dark module
  }

  private drawVersionBits(): void {
    if (this.version < 7) return;
    let rem = this.version;
    for (let k = 0; k < 12; k++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (this.version << 12) | rem;
    for (let k = 0; k < 18; k++) {
      const isDark = ((bits >>> k) & 1) === 1;
      const a = this.size - 11 + (k % 3);
      const b = Math.floor(k / 3);
      this.setFn(a, b, isDark);
      this.setFn(b, a, isDark);
    }
  }

  /** Zigzag placement: column pairs from the right, alternating up/down, skipping the timing column. */
  placeCodewords(codewords: readonly number[]): void {
    const n = this.size;
    const totalBits = codewords.length * 8;
    let bitIndex = 0;
    let goingUp = true;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let step = 0; step < n; step++) {
        const row = goingUp ? n - 1 - step : step;
        for (const col of [right, right - 1]) {
          if (this.reserved[row][col] || bitIndex >= totalBits) continue;
          this.dark[row][col] = ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex++;
        }
      }
      goingUp = !goingUp;
    }
  }

  applyMask(mask: number): void {
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        if (!this.reserved[r][c] && maskHit(mask, r, c)) this.dark[r][c] = !this.dark[r][c];
      }
    }
  }
}

function maskHit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

// ---------- Penalty scoring ----------

const FINDER_LIKE = [
  [true, false, true, true, true, false, true, false, false, false, false],
  [false, false, false, false, true, false, true, true, true, false, true],
];

function linePenalty(line: readonly boolean[]): number {
  let score = 0;
  let runLength = 1;
  for (let k = 1; k <= line.length; k++) {
    if (k < line.length && line[k] === line[k - 1]) { runLength++; continue; }
    if (runLength >= 5) score += 3 + (runLength - 5); // N1
    runLength = 1;
  }
  for (let start = 0; start + 11 <= line.length; start++) {
    if (FINDER_LIKE.some((pattern) => pattern.every((v, k) => line[start + k] === v))) score += 40; // N3
  }
  return score;
}

function penalty(grid: Grid): number {
  const n = grid.length;
  let score = 0;
  let darkCount = 0;
  for (let k = 0; k < n; k++) {
    score += linePenalty(grid[k]);
    score += linePenalty(grid.map((row) => row[k]));
  }
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (grid[r][c]) darkCount++;
      if (r + 1 < n && c + 1 < n) {
        const v = grid[r][c];
        if (grid[r][c + 1] === v && grid[r + 1][c] === v && grid[r + 1][c + 1] === v) score += 3; // N2
      }
    }
  }
  const percent = (darkCount * 100) / (n * n);
  return score + 10 * Math.floor(Math.abs(percent - 50) / 5); // N4
}

// ---------- Public API ----------

/** Module matrix for `text` (true = dark), without quiet zone. */
export function qrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const version = chooseVersion(bytes.length);
  const codewords = addEccAndInterleave(encodeData(bytes, version), version);
  let best: Grid | undefined;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const symbol = new QrSymbol(version);
    symbol.drawFunctionPatterns();
    symbol.placeCodewords(codewords);
    symbol.applyMask(mask);
    symbol.drawFormatBits(mask);
    const score = penalty(symbol.dark);
    if (score < bestScore) {
      bestScore = score;
      best = symbol.dark;
    }
  }
  return best as Grid;
}

/** Standalone SVG (no inline style attributes) with a white background and currentColor modules. */
export function qrSvg(text: string, opts: { size?: number; margin?: number } = {}): string {
  const grid = qrMatrix(text);
  const margin = Math.max(0, Math.floor(opts.margin ?? 4));
  const extent = grid.length + margin * 2;
  const size = Math.max(1, Math.floor(opts.size ?? extent * 8));
  const parts: string[] = [];
  grid.forEach((row, r) => {
    let c = 0;
    while (c < row.length) {
      if (!row[c]) { c++; continue; }
      const start = c;
      while (c < row.length && row[c]) c++;
      parts.push(`M${start + margin} ${r + margin}h${c - start}v1h-${c - start}z`);
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${extent} ${extent}" width="${size}" height="${size}" role="img" shape-rendering="crispEdges">`
    + `<rect width="${extent}" height="${extent}" fill="#fff"/>`
    + `<path fill="currentColor" d="${parts.join('')}"/></svg>`;
}
