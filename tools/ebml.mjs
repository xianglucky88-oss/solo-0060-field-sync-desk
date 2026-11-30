// Minimal EBML/Matroska writer used only by the fixture generator.
// It writes a WebM file with one VFR VP8 video track, no audio, plus a Tags
// element carrying the frame index. Positions are fixed-width so the
// SeekHead/Cues can be laid out in one pass.

const ID = {
  EBML: 0x1a45dfa3,
  EBMLVersion: 0x4286,
  EBMLReadVersion: 0x42f7,
  EBMLMaxIDLength: 0x42f2,
  EBMLMaxSizeLength: 0x42f3,
  DocType: 0x4282,
  DocTypeVersion: 0x4287,
  DocTypeReadVersion: 0x4285,
  Segment: 0x18538067,
  SeekHead: 0x114d9b74,
  Seek: 0x4dbb,
  SeekID: 0x53ab,
  SeekPosition: 0x53ac,
  Info: 0x1549a966,
  TimecodeScale: 0x2ad7b1,
  MuxingApp: 0x4d80,
  WritingApp: 0x5741,
  Duration: 0x4489,
  Tracks: 0x1654ae6b,
  TrackEntry: 0xae,
  TrackNumber: 0xd7,
  TrackUID: 0x73c5,
  TrackType: 0x83,
  FlagLacing: 0x9c,
  CodecID: 0x86,
  Video: 0xe0,
  PixelWidth: 0xb0,
  PixelHeight: 0xba,
  Tags: 0x1254c367,
  Tag: 0x7373,
  Targets: 0x63c0,
  SimpleTag: 0x67c8,
  TagName: 0x45a3,
  TagString: 0x4487,
  Cluster: 0x1f43b675,
  Timecode: 0xe7,
  SimpleBlock: 0xa3,
  Cues: 0x1c53bb6b,
  CuePoint: 0xbb,
  CueTime: 0xb3,
  CueTrackPositions: 0xb7,
  CueTrack: 0xf7,
  CueClusterPosition: 0xf1,
};

function idBytes(id) {
  const bytes = [];
  for (let shift = 24; shift >= 0; shift -= 8) {
    const byte = (id >>> shift) & 0xff;
    if (bytes.length || byte) bytes.push(byte);
  }
  return Buffer.from(bytes);
}

function sizeBytes(size) {
  let length = 1;
  while (size >= 2 ** (7 * length) - 1) length++;
  if (length > 8) throw new Error('size too large');
  const buffer = Buffer.alloc(length);
  let value = size;
  for (let index = length - 1; index >= 0; index--) {
    buffer[index] = value & 0xff;
    value = Math.floor(value / 256);
  }
  buffer[0] |= 1 << (8 - length);
  return buffer;
}

export function element(id, payload) {
  return Buffer.concat([idBytes(id), sizeBytes(payload.length), payload]);
}

export function uint(value, width = 0) {
  const bytes = [];
  let rest = value;
  do { bytes.unshift(rest & 0xff); rest = Math.floor(rest / 256); } while (rest > 0);
  const minimum = bytes.length;
  const length = Math.max(width, minimum);
  const buffer = Buffer.alloc(length);
  Buffer.from(bytes).copy(buffer, length - minimum);
  return buffer;
}

export const uintElement = (id, value, width = 0) => element(id, uint(value, width));
export const stringElement = (id, value) => element(id, Buffer.from(value, 'utf8'));
export const float64Element = (id, value) => {
  const buffer = Buffer.alloc(8);
  buffer.writeDoubleBE(value, 0);
  return element(id, buffer);
};

function simpleBlock(track, relativeMs, keyframe, payload) {
  const header = Buffer.alloc(4);
  header[0] = 0x80 | track;
  header.writeInt16BE(relativeMs, 1);
  header[3] = keyframe ? 0x80 : 0x00;
  return element(ID.SimpleBlock, Buffer.concat([header, payload]));
}

function cluster(timecodeMs, blocks) {
  return element(ID.Cluster, Buffer.concat([
    uintElement(ID.Timecode, timecodeMs),
    ...blocks.map((block) => simpleBlock(1, block.relativeMs, block.keyframe, block.data)),
  ]));
}

function tagsElement(tags) {
  const simple = Object.entries(tags).map(([name, value]) => element(ID.SimpleTag, Buffer.concat([
    stringElement(ID.TagName, name),
    stringElement(ID.TagString, value),
  ])));
  return element(ID.Tags, element(ID.Tag, Buffer.concat([
    element(ID.Targets, Buffer.alloc(0)),
    ...simple,
  ])));
}

function seekHeadElement(positions) {
  const entries = Object.entries(positions).map(([id, position]) => element(ID.Seek, Buffer.concat([
    element(ID.SeekID, idBytes(ID[id])),
    uintElement(ID.SeekPosition, position, 8),
  ])));
  return element(ID.SeekHead, Buffer.concat(entries));
}

/**
 * Build a WebM file.
 * @param {object} options
 * @param {number} options.width
 * @param {number} options.height
 * @param {number} options.durationMs  presentation end of the last frame
 * @param {Array<{startMs:number,keyframe:boolean,data:Uint8Array}>} options.frames
 * @param {Record<string,string>} [options.tags]
 */
export function buildWebm({ width, height, durationMs, frames, tags = {} }) {
  if (!frames.length) throw new Error('no frames');
  if (frames[0].startMs !== 0) throw new Error('the picture must start at zero');

  const header = element(ID.EBML, Buffer.concat([
    uintElement(ID.EBMLVersion, 1),
    uintElement(ID.EBMLReadVersion, 1),
    uintElement(ID.EBMLMaxIDLength, 4),
    uintElement(ID.EBMLMaxSizeLength, 8),
    stringElement(ID.DocType, 'webm'),
    uintElement(ID.DocTypeVersion, 4),
    uintElement(ID.DocTypeReadVersion, 2),
  ]));

  const info = element(ID.Info, Buffer.concat([
    uintElement(ID.TimecodeScale, 1_000_000),
    stringElement(ID.MuxingApp, 'field-sync-desk fixture'),
    stringElement(ID.WritingApp, 'field-sync-desk fixture'),
    float64Element(ID.Duration, durationMs),
  ]));

  const tracks = element(ID.Tracks, element(ID.TrackEntry, Buffer.concat([
    uintElement(ID.TrackNumber, 1),
    uintElement(ID.TrackUID, 1),
    uintElement(ID.TrackType, 1),
    uintElement(ID.FlagLacing, 0),
    stringElement(ID.CodecID, 'V_VP8'),
    element(ID.Video, Buffer.concat([
      uintElement(ID.PixelWidth, width),
      uintElement(ID.PixelHeight, height),
    ])),
  ])));

  const tagsBuffer = element(ID.Tags, element(ID.Tag, Buffer.concat([
    element(ID.Targets, Buffer.alloc(0)),
    ...Object.entries(tags).map(([name, value]) => element(ID.SimpleTag, Buffer.concat([
      stringElement(ID.TagName, name),
      stringElement(ID.TagString, value),
    ]))),
  ])));

  // One cluster per keyframe, so seeking does not scan the whole file.
  const clusters = [];
  let current = null;
  for (const frame of frames) {
    if (!current || frame.keyframe) {
      current = { timecode: frame.startMs, blocks: [] };
      clusters.push(current);
    }
    current.blocks.push({
      relativeMs: frame.startMs - current.timecode,
      keyframe: Boolean(frame.keyframe),
      data: Buffer.from(frame.data),
    });
  }
  const clusterBuffers = clusters.map((entry) => cluster(entry.timecode, entry.blocks));

  // Fixed-width positions keep every element length stable across passes.
  const seekHeadLength = seekHeadElement({ Info: 0, Tracks: 0, Tags: 0, Cues: 0 }).length;
  const infoPos = seekHeadLength;
  const tracksPos = infoPos + info.length;
  const tagsPos = tracksPos + tracks.length;
  const firstClusterPos = tagsPos + tagsBuffer.length;
  const clusterPositions = [];
  let running = firstClusterPos;
  for (const buffer of clusterBuffers) { clusterPositions.push(running); running += buffer.length; }

  const cues = element(ID.Cues, Buffer.concat(clusters.map((entry, index) => element(ID.CuePoint, Buffer.concat([
    uintElement(ID.CueTime, entry.timecode),
    element(ID.CueTrackPositions, Buffer.concat([
      uintElement(ID.CueTrack, 1),
      uintElement(ID.CueClusterPosition, clusterPositions[index], 8),
    ])),
  ])))));

  const seekHead = seekHeadElement({
    Info: infoPos,
    Tracks: tracksPos,
    Tags: tagsPos,
    Cues: running,
  });

  const payload = Buffer.concat([seekHead, info, tracks, tagsBuffer, ...clusterBuffers, cues]);
  return Buffer.concat([header, element(ID.Segment, payload)]);
}
