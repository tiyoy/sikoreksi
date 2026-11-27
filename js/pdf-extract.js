(function (global) {
  'use strict';

  /**
   * Parses a valid JPEG stream starting at bytes[start] === 0xFF, bytes[start+1] === 0xD8.
   * Respects segment lengths (so EXIF/APPn embedded thumbnails with FF D9 do not truncate)
   * and skips byte-stuffed 0xFF 0x00 and restart markers 0xFF 0xD0..0xD7 in entropy data.
   * Returns end index (exclusive) of the JPEG stream, or -1 if malformed.
   */
  function findJpegEnd(bytes, start) {
    const len = bytes.length;
    if (start + 4 >= len) return -1;
    if (bytes[start] !== 0xff || bytes[start + 1] !== 0xd8 || bytes[start + 2] !== 0xff) {
      return -1;
    }

    let pos = start + 2;
    let sawSos = false;

    while (pos < len - 1) {
      // Skip fill 0xFF bytes before marker code
      if (bytes[pos] !== 0xff) return -1;
      while (pos < len && bytes[pos] === 0xff) pos++;
      if (pos >= len) return -1;

      const marker = bytes[pos++];

      // EOI
      if (marker === 0xd9) {
        return sawSos ? pos : -1;
      }

      // Standalone markers without length field (TEM 0x01, RST0..7 0xD0..0xD7, SOI 0xD8)
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        continue;
      }

      // Markers with 2-byte big-endian length (including the 2 length bytes)
      if (pos + 2 > len) return -1;
      const segLen = (bytes[pos] << 8) | bytes[pos + 1];
      if (segLen < 2 || pos + segLen > len) return -1;
      pos += segLen;

      // SOS (Start of Scan): enter entropy-coded scan data until next non-stuffed, non-RST marker
      if (marker === 0xda) {
        sawSos = true;
        while (pos < len - 1) {
          if (bytes[pos] === 0xff) {
            const next = bytes[pos + 1];
            if (next === 0x00) {
              pos += 2; // byte stuffing
              continue;
            }
            if (next === 0xff) {
              pos += 1; // fill byte
              continue;
            }
            if (next >= 0xd0 && next <= 0xd7) {
              pos += 2; // restart marker inside entropy stream
              continue;
            }
            // Reached next real marker (EOI or another scan/table marker for progressive JPEG)
            break;
          }
          pos++;
        }
      }
    }

    return -1;
  }

  function extractJpegStreamsFromPdf(uint8Array, minBytes) {
    const minSize = typeof minBytes === 'number' && minBytes >= 0 ? minBytes : 4096;
    if (!(uint8Array instanceof Uint8Array)) {
      return [];
    }

    const jpegs = [];
    const len = uint8Array.length;
    let i = 0;

    while (i < len - 3) {
      if (uint8Array[i] === 0xff && uint8Array[i + 1] === 0xd8 && uint8Array[i + 2] === 0xff) {
        const end = findJpegEnd(uint8Array, i);
        if (end > i) {
          const sliceLen = end - i;
          if (sliceLen >= minSize) {
            jpegs.push(uint8Array.slice(i, end));
          }
          i = end;
          continue;
        }
      }
      i++;
    }

    return jpegs;
  }

  function extractImagesFromPdfBuffer(arrayBuffer, minBytes) {
    if (!arrayBuffer) return { jpegs: [], pageCount: 0 };
    const bytes = arrayBuffer instanceof Uint8Array
      ? arrayBuffer
      : new Uint8Array(arrayBuffer);
    const jpegs = extractJpegStreamsFromPdf(bytes, minBytes);
    return { jpegs, pageCount: jpegs.length };
  }

  const api = {
    extractJpegStreamsFromPdf,
    extractImagesFromPdfBuffer
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.SIKOREKSI = global.SIKOREKSI || {};
    global.SIKOREKSI.pdfExtract = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
