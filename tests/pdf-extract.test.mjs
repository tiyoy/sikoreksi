import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pdfExtract = require('../js/pdf-extract.js');

/**
 * Helper: constructs a synthetic valid JPEG byte stream with APP1 EXIF segment
 * (optionally containing fake 0xFF 0xD9 bytes inside EXIF), SOS, entropy data
 * (optionally containing byte-stuffed 0xFF 0x00), and trailing EOI 0xFF 0xD9.
 */
function buildSyntheticJpeg({ bodyBytes = 5000, includeFakeEoiInExif = false, includeByteStuffing = false }) {
  const parts = [];
  // SOI
  parts.push(new Uint8Array([0xff, 0xd8]));

  // APP1 segment (0xFF 0xE1) with length field (includes the 2 length bytes)
  const exifPayload = includeFakeEoiInExif
    ? new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xd9, 0x11, 0x22])
    : new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x01, 0x02]);
  const app1Len = exifPayload.length + 2;
  parts.push(new Uint8Array([0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff]));
  parts.push(exifPayload);

  // SOF0 marker (0xFF 0xC0) length 11
  parts.push(new Uint8Array([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x10, 0x00, 0x10, 0x01, 0x01, 0x11, 0x00]));

  // SOS marker (0xFF 0xDA) length 8
  parts.push(new Uint8Array([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]));

  // Entropy-coded scan payload
  const entropy = new Uint8Array(bodyBytes);
  entropy.fill(0x55);
  if (includeByteStuffing && bodyBytes > 20) {
    entropy[10] = 0xff;
    entropy[11] = 0x00; // stuffed FF
    entropy[12] = 0xd9; // literal D9 after stuffed FF, NOT an EOI
  }
  parts.push(entropy);

  // True EOI
  parts.push(new Uint8Array([0xff, 0xd9]));

  const totalLen = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function concatBytes(chunks) {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

test('extractImagesFromPdfBuffer extracts 2 scanned pages and ignores tiny thumbnails', () => {
  const enc = new TextEncoder();
  const page1 = buildSyntheticJpeg({ bodyBytes: 5200 });
  const tinyThumb = buildSyntheticJpeg({ bodyBytes: 300 });
  const page2 = buildSyntheticJpeg({ bodyBytes: 6100 });

  const pdfBytes = concatBytes([
    enc.encode('%PDF-1.4\n1 0 obj\n<< /Subtype /Image /Filter /DCTDecode >>\nstream\n'),
    page1,
    enc.encode('\nendstream\nendobj\n2 0 obj\nstream\n'),
    tinyThumb,
    enc.encode('\nendstream\nendobj\n3 0 obj\nstream\n'),
    page2,
    enc.encode('\nendstream\nendobj\n%%EOF')
  ]);

  const result = pdfExtract.extractImagesFromPdfBuffer(pdfBytes.buffer);
  assert.equal(result.pageCount, 2);
  assert.equal(result.jpegs.length, 2);
  assert.equal(result.jpegs[0].length, page1.length);
  assert.equal(result.jpegs[1].length, page2.length);
});

test('extractJpegStreamsFromPdf does not truncate on EXIF FF D9 or stuffed FF 00', () => {
  const enc = new TextEncoder();
  const trickyJpeg = buildSyntheticJpeg({
    bodyBytes: 5000,
    includeFakeEoiInExif: true,
    includeByteStuffing: true
  });

  const pdfBytes = concatBytes([
    enc.encode('%PDF-1.7\nstream\n'),
    trickyJpeg,
    enc.encode('\nendstream\n%%EOF')
  ]);

  const jpegs = pdfExtract.extractJpegStreamsFromPdf(pdfBytes);
  assert.equal(jpegs.length, 1);
  assert.equal(jpegs[0].length, trickyJpeg.length);
  assert.equal(jpegs[0][0], 0xff);
  assert.equal(jpegs[0][1], 0xd8);
  assert.equal(jpegs[0][jpegs[0].length - 2], 0xff);
  assert.equal(jpegs[0][jpegs[0].length - 1], 0xd9);
});

test('extractImagesFromPdfBuffer returns empty result for text-only vector PDF', () => {
  const enc = new TextEncoder();
  const textPdf = enc.encode('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');
  const result = pdfExtract.extractImagesFromPdfBuffer(textPdf.buffer);
  assert.equal(result.pageCount, 0);
  assert.deepEqual(result.jpegs, []);
});
