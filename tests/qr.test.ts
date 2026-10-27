import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { qrMatrix, qrSvg } from '../packages/domain/src/qr';

const PX_PER_MODULE = 8;
const QUIET_ZONE = 4;
const DECODE_SCRIPT = [
  'import sys, cv2',
  'img = cv2.imread(sys.argv[1], cv2.IMREAD_GRAYSCALE)',
  'text, _, _ = cv2.QRCodeDetector().detectAndDecode(img)',
  "sys.stdout.buffer.write(text.encode('utf-8'))",
].join('\n');

const versionSize = (version: number) => version * 4 + 17;

function hasOpenCv(): boolean {
  const probe = spawnSync('python3', ['-c', 'import cv2'], { encoding: 'utf8' });
  return probe.status === 0;
}

/** Binary PGM (P5): 8 px per module, 4-module white quiet zone. */
function writePgm(grid: boolean[][], file: string): void {
  const side = (grid.length + QUIET_ZONE * 2) * PX_PER_MODULE;
  const pixels = Buffer.alloc(side * side, 255);
  grid.forEach((row, r) => row.forEach((isDark, c) => {
    if (!isDark) return;
    for (let dy = 0; dy < PX_PER_MODULE; dy++) {
      const y = (r + QUIET_ZONE) * PX_PER_MODULE + dy;
      pixels.fill(0, y * side + (c + QUIET_ZONE) * PX_PER_MODULE, y * side + (c + QUIET_ZONE + 1) * PX_PER_MODULE);
    }
  }));
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`P5\n${side} ${side}\n255\n`, 'ascii'), pixels]));
}

function decodeWithOpenCv(grid: boolean[][]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-test-'));
  const file = path.join(dir, 'code.pgm');
  try {
    writePgm(grid, file);
    const run = spawnSync('python3', ['-c', DECODE_SCRIPT, file], { encoding: 'utf8', cwd: dir });
    assert.equal(run.status, 0, run.stderr);
    return run.stdout;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('qr: version 1 is 21x21 and the matrix is square booleans', () => {
  const grid = qrMatrix('HELLO');
  assert.equal(grid.length, 21);
  assert.ok(grid.every((row) => row.length === 21 && row.every((v) => typeof v === 'boolean')));
  // Finder corners are dark, separators light.
  assert.equal(grid[0][0], true);
  assert.equal(grid[0][20], true);
  assert.equal(grid[20][0], true);
  assert.equal(grid[7][7], false);
});

test('qr: picks the smallest version that fits (byte mode, level M)', () => {
  const url60 = `http://107.151.246.46:8088/s/${'a'.repeat(60 - 29)}`;
  assert.equal(url60.length, 60);
  assert.equal(qrMatrix(url60).length, versionSize(4)); // v4-M holds 62 bytes
  assert.equal(qrMatrix('x'.repeat(14)).length, versionSize(1));
  assert.equal(qrMatrix('x'.repeat(15)).length, versionSize(2));
  assert.equal(qrMatrix('x'.repeat(213)).length, versionSize(10));
  assert.equal(qrMatrix('x'.repeat(412)).length, versionSize(15));
});

test('qr: data beyond version 15-M throws qr_too_long', () => {
  assert.throws(() => qrMatrix('x'.repeat(413)), /^Error: qr_too_long$/);
  assert.throws(() => qrMatrix('码'.repeat(138)), /qr_too_long/); // 414 UTF-8 bytes
});

test('qr: svg is standalone, CSP-safe and uses currentColor', () => {
  const svg = qrSvg('HELLO', { size: 200 });
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29" width="200" height="200" role="img"'));
  assert.doesNotMatch(svg, /style=/i);
  assert.match(svg, /<path fill="currentColor" d="M/);
  assert.match(svg, /<rect width="29" height="29" fill="#fff"\/>/);
  assert.equal((svg.match(/<path/g) ?? []).length, 1);
  assert.match(qrSvg('HELLO', { margin: 0 }), /viewBox="0 0 21 21"/);
});

const DECODE_CASES = [
  'http://107.151.246.46:8088/s/du-gate-demo/order',
  'https://order.example.com/s/du-gate-demo/order?src=qr&table='.padEnd(120, 'T7'),
  'HELLO',
  '扫码点单 ADDA',
];

test('qr: real decoder (OpenCV) reads back every payload', (t) => {
  if (!hasOpenCv()) {
    t.skip('python3 with cv2 is not available');
    return;
  }
  assert.equal(DECODE_CASES[1].length, 120);
  for (const text of DECODE_CASES) {
    assert.equal(decodeWithOpenCv(qrMatrix(text)), text, `decode mismatch for ${text}`);
  }
});

test('qr: real decoder reads a near-capacity version 15 symbol', (t) => {
  if (!hasOpenCv()) {
    t.skip('python3 with cv2 is not available');
    return;
  }
  const text = Array.from({ length: 400 }, (_, k) => String.fromCharCode(48 + ((k * 7) % 43))).join('');
  const grid = qrMatrix(text);
  assert.equal(grid.length, versionSize(15));
  assert.equal(decodeWithOpenCv(grid), text);
});
