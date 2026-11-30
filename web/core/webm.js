// Reads a WebM file containing a single VP8 video track.
//
// The parser returns per-frame presentation starts (from the block
// timestamps), each frame's end (the next frame's start), and the end of the
// last frame (the Duration element). No audio track is expected.

const ID = {
  EBML: 0x1a45dfa3,
  DocType: 0x4282,
  Segment: 0x18538067,
  Info: 0x1549a966,
  TimecodeScale: 0x2ad7b1,
  Duration: 0x4489,
  Tracks: 0x1654ae6b,
  TrackEntry: 0xae,
  TrackNumber: 0xd7,
  TrackType: 0x83,
  CodecID: 0x86,
  Video: 0xe0,
  PixelWidth: 0xb0,
  PixelHeight: 0xba,
  DefaultDuration: 0x23e383,
  Tags: 0x1254c367,
  Tag: 0x7373,
  SimpleTag: 0x67c8,
  TagName: 0x45a3,
  TagString: 0x4487,
  Cluster: 0x1f43b675,
  Timecode: 0xe7,
  SimpleBlock: 0xa3,
};

function readVint(view, position, isId) {
  if (position >= view.byteLength) throw new Error('WebM 数据在读取可变整数时结束。');
  const first = view.getUint8(position);
  if (first === 0) throw new Error('WebM 可变整数无效。');
  let length = 1;
  let mask = 0x80;
  while ((first & mask) === 0) { mask >>= 1; length++; }
  if (length > 8) throw new Error('WebM 可变整数过长。');
  let value = isId ? first : first & (mask - 1);
  for (let index = 1; index < length; index++) {
    if (position + index >= view.byteLength) throw new Error('WebM 数据在读取可变整数时结束。');
    value = value * 256 + view.getUint8(position + index);
  }
  return { value, length };
}

function readId(view, position) {
  return readVint(view, position, true);
}

function readSize(view, position) {
  const { value, length } = readVint(view, position, false);
  if (value === 2 ** (7 * length) - 1) throw new Error('WebM 不支持未知长度的元素。');
  return { value, length };
}

function* children(view, start, end) {
  let at = start;
  while (at < end) {
    const id = readId(view, at);
    const size = readSize(view, at + id.length);
    const dataStart = at + id.length + size.length;
    const dataEnd = dataStart + size.value;
    if (dataEnd > end) throw new Error('WebM 元素长度超出父元素。');
    yield { id: id.value, start: at, dataStart, dataEnd };
    at = dataEnd;
  }
}

function readUint(view, start, end) {
  let value = 0;
  for (let at = start; at < end; at++) value = value * 256 + view.getUint8(at);
  return value;
}

function readFloat(view, start, end) {
  if (end - start === 4) return view.getFloat32(start);
  if (end - start === 8) return view.getFloat64(start);
  throw new Error('WebM 浮点长度无效。');
}

function readString(view, start, end) {
  let text = '';
  for (let at = start; at < end; at++) text += String.fromCharCode(view.getUint8(at));
  return text;
}

function findOne(view, start, end, wanted) {
  for (const child of children(view, start, end)) {
    if (child.id === wanted) return child;
  }
  return null;
}

function parseInfo(view, start, end, result) {
  for (const child of children(view, start, end)) {
    if (child.id === ID.TimecodeScale) result.timecodeScale = readUint(view, child.dataStart, child.dataEnd);
    else if (child.id === ID.Duration) result.durationUnits = readFloat(view, child.dataStart, child.dataEnd);
  }
}

function parseTracks(view, start, end, result) {
  for (const entry of children(view, start, end)) {
    if (entry.id !== ID.TrackEntry) continue;
    const track = { number: 0, type: 0, codec: '', width: 0, height: 0, defaultDuration: 0 };
    for (const child of children(view, entry.dataStart, entry.dataEnd)) {
      if (child.id === ID.TrackNumber) track.number = readUint(view, child.dataStart, child.dataEnd);
      else if (child.id === ID.TrackType) track.type = readUint(view, child.dataStart, child.dataEnd);
      else if (child.id === ID.CodecID) track.codec = readString(view, child.dataStart, child.dataEnd);
      else if (child.id === ID.DefaultDuration) track.defaultDuration = readUint(view, child.dataStart, child.dataEnd);
      else if (child.id === ID.Video) {
        for (const video of children(view, child.dataStart, child.dataEnd)) {
          if (video.id === ID.PixelWidth) track.width = readUint(view, video.dataStart, video.dataEnd);
          else if (video.id === ID.PixelHeight) track.height = readUint(view, video.dataStart, video.dataEnd);
        }
      }
    }
    result.tracks.push(track);
  }
}

function parseTags(view, start, end, result) {
  for (const tag of children(view, start, end)) {
    if (tag.id !== ID.Tag) continue;
    for (const simple of children(view, tag.dataStart, tag.dataEnd)) {
      if (simple.id !== ID.SimpleTag) continue;
      let name = null, value = null;
      for (const field of children(view, simple.dataStart, simple.dataEnd)) {
        if (field.id === ID.TagName) name = readString(view, field.dataStart, field.dataEnd);
        else if (field.id === ID.TagString) value = readString(view, field.dataStart, field.dataEnd);
      }
      if (name) result.tags[name] = value;
    }
  }
}

function parseSimpleBlock(view, block, frames, scaleMs) {
  const track = readVint(view, block.dataStart, false);
  let at = block.dataStart + track.length;
  if (at + 3 > block.dataEnd) throw new Error('WebM 块头不完整。');
  const relative = view.getInt16(at, false); at += 2;
  const flags = view.getUint8(at); at += 1;
  if (flags & 0x06) throw new Error('WebM 块不支持组帧（lacing）。');
  const data = new Uint8Array(block.dataEnd - at);
  for (let index = 0; index < data.length; index++) data[index] = view.getUint8(at + index);
  frames.push({ trackNumber: track.value, relative, keyframe: Boolean(flags & 0x80), data, clusterTimecode: null });
}

/**
 * Parse a WebM buffer.
 * @param {ArrayBuffer|Uint8Array} source
 */
export function parseWebm(source) {
  const bytes = source instanceof Uint8Array ? source : new Uint8Array(source);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const result = { timecodeScale: 1_000_000, durationUnits: 0, tracks: [], tags: {}, frames: [] };
  const header = readId(view, 0);
  if (header.value !== ID.EBML) throw new Error('需要 WebM 文件。');
  const headerSize = readSize(view, header.length);
  let at = header.length + headerSize.length + headerSize.value;

  const segment = readId(view, at);
  if (segment.value !== ID.Segment) throw new Error('WebM 缺少 Segment。');
  const segmentSize = readSize(view, at + segment.length);
  const segmentStart = at + segment.length + segmentSize.length;
  const segmentEnd = Math.min(view.byteLength, segmentStart + segmentSize.value);

  const rawFrames = [];
  for (const element of children(view, segmentStart, segmentEnd)) {
    if (element.id === ID.Info) parseInfo(view, element.dataStart, element.dataEnd, result);
    else if (element.id === ID.Tracks) parseTracks(view, element.dataStart, element.dataEnd, result);
    else if (element.id === ID.Tags) parseTags(view, element.dataStart, element.dataEnd, result);
    else if (element.id === ID.Cluster) {
      let clusterTimecode = 0;
      const blocks = [];
      for (const child of children(view, element.dataStart, element.dataEnd)) {
        if (child.id === ID.Timecode) clusterTimecode = readUint(view, child.dataStart, child.dataEnd);
        else if (child.id === ID.SimpleBlock) blocks.push(child);
      }
      for (const block of blocks) {
        const before = rawFrames.length;
        parseSimpleBlock(view, block, rawFrames, result.timecodeScale / 1_000_000);
        for (let index = before; index < rawFrames.length; index++) rawFrames[index].clusterTimecode = clusterTimecode;
      }
    }
  }

  const videoTracks = result.tracks.filter((track) => track.type === 1);
  if (videoTracks.length !== 1) throw new Error('WebM 需要且只能有一条画轨。');
  if (result.tracks.some((track) => track.type === 2)) throw new Error('画面文件不应包含声轨。');
  const track = videoTracks[0];
  if (track.codec !== 'V_VP8') throw new Error('画轨需要 VP8 编码。');

  const unitMs = result.timecodeScale / 1_000_000;
  rawFrames.sort((a, b) => (a.clusterTimecode + a.relative) - (b.clusterTimecode + b.relative));
  if (!rawFrames.length) throw new Error('画面文件没有帧。');

  const starts = rawFrames.map((frame) => (frame.clusterTimecode + frame.relative) * unitMs);
  if (Math.abs(starts[0]) > 1e-6) throw new Error('画轨需要从零点开始。');

  const durationMs = result.durationUnits * unitMs;
  const frames = rawFrames.map((frame, index) => {
    const startMs = starts[index];
    const endMs = index + 1 < starts.length ? starts[index + 1] : durationMs;
    return {
      index,
      startMs,
      endMs,
      start: startMs / 1000,
      end: endMs / 1000,
      keyframe: frame.keyframe,
      data: frame.data,
    };
  });

  for (let index = 1; index < frames.length; index++) {
    if (frames[index].startMs <= frames[index - 1].startMs) throw new Error('画轨帧时间未严格递增。');
  }
  const last = frames[frames.length - 1];
  if (!(last.endMs > last.startMs)) throw new Error('画轨缺少末帧结束时刻。');

  return {
    width: track.width,
    height: track.height,
    codec: track.codec,
    timecodeScale: result.timecodeScale,
    durationMs,
    duration: durationMs / 1000,
    frameCount: frames.length,
    frames,
    tags: result.tags,
    tracks: result.tracks,
  };
}

/** Look up the frame containing `time` (seconds) on a half-open interval. */
export function frameAt(frames, time) {
  if (!frames.length) return null;
  if (time < frames[0].start || time >= frames[frames.length - 1].end) return null;
  let low = 0, high = frames.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (frames[middle].start <= time) low = middle; else high = middle - 1;
  }
  return frames[low];
}
