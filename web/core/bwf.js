const BEXT_MIN_SIZE = 320;
const BEXT_CHUNK_SIZE = 602;
const decoder = new TextDecoder('utf-8', { fatal: false });

function readField(bytes, offset, length) {
  let end = offset;
  const limit = offset + length;
  while(end < limit && bytes[end] !== 0) end++;
  return decoder.decode(bytes.subarray(offset, end)).replace(/\s+$/, '');
}

function writeField(bytes, offset, length, value) {
  const encoded = new TextEncoder().encode(String(value ?? ''));
  bytes.set(encoded.subarray(0, Math.min(length, encoded.length)), offset);
}

function readUint64(view, offset) {
  const low = view.getUint32(offset, true), high = view.getUint32(offset + 4, true);
  return high * 4294967296 + low;
}

function writeUint64(view, offset, value) {
  const safe = Math.max(0, Math.round(Number(value) || 0));
  view.setUint32(offset, safe % 4294967296, true);
  view.setUint32(offset + 4, Math.floor(safe / 4294967296), true);
}

export function parseBext(view) {
  if(!view || view.byteLength < BEXT_MIN_SIZE) return null;
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  const date = readField(bytes, 320, 10);
  const time = readField(bytes, 330, 8);
  return {
    description: readField(bytes, 0, 256),
    originator: readField(bytes, 256, 32),
    originatorReference: readField(bytes, 288, 32),
    date: date || null,
    time: time || null,
    timeReference: view.byteLength >= 346 ? readUint64(view, 338) : null,
    version: view.byteLength >= 348 ? view.getUint16(346, true) : null
  };
}

export function encodeBext(bext = {}, length = BEXT_CHUNK_SIZE) {
  const size = Math.max(BEXT_MIN_SIZE, Math.floor(length));
  const bytes = new Uint8Array(size), view = new DataView(bytes.buffer);
  writeField(bytes, 0, 256, bext.description);
  writeField(bytes, 256, 32, bext.originator);
  writeField(bytes, 288, 32, bext.originatorReference);
  writeField(bytes, 320, 10, bext.date);
  writeField(bytes, 330, 8, bext.time);
  if(size >= 346) writeUint64(view, 338, bext.timeReference ?? 0);
  if(size >= 348) view.setUint16(346, bext.version ?? 1, true);
  return bytes;
}

export { BEXT_MIN_SIZE, BEXT_CHUNK_SIZE };
