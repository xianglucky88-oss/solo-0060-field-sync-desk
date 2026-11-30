// Decodes the silent WebM picture and presents exact frames.
//
// The clip is variable-frame-rate: a frame's presentation start is its block
// timestamp and a frame lasts until the next frame's start (the last one
// until the segment Duration). Nothing here assumes a constant frame rate.
//
// Short clips are decoded once into ImageBitmaps so a scrub can present any
// frame immediately. Longer clips decode on demand from the nearest keyframe.

import { parseWebm, frameAt } from './webm.js';

const PREDECODE_LIMIT = 1200;

function requireWebCodecs() {
  if (typeof VideoDecoder === 'undefined' || typeof EncodedVideoChunk === 'undefined') {
    throw new Error('本机 Chrome 不支持 WebCodecs，无法解码画面。');
  }
}

function chunkFor(frame) {
  return new EncodedVideoChunk({
    type: frame.keyframe ? 'key' : 'delta',
    timestamp: Math.round(frame.startMs * 1000),
    duration: Math.round((frame.endMs - frame.startMs) * 1000),
    data: frame.data,
  });
}

function keyframeAtOrBefore(frames, index) {
  for (let at = index; at >= 0; at--) if (frames[at].keyframe) return at;
  return 0;
}

export async function loadWebmPicture(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const parsed = parseWebm(bytes);
  const { frames } = parsed;
  const images = new Map();
  let decodeAll = frames.length <= PREDECODE_LIMIT;

  async function decodeRange(first, last) {
    requireWebCodecs();
    const output = [];
    let failure = null;
    const decoder = new VideoDecoder({
      output: (videoFrame) => output.push(videoFrame),
      error: (error) => { failure = error; },
    });
    decoder.configure({ codec: 'vp8', codedWidth: parsed.width, codedHeight: parsed.height });
    for (let index = first; index <= last; index++) {
      decoder.decode(chunkFor(frames[index]));
      if (decoder.decodeQueueSize > 24) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    await decoder.flush();
    decoder.close();
    if (failure) throw failure;
    if (output.length !== last - first + 1) {
      for (const frame of output) frame.close();
      throw new Error('画面解码帧数不符。');
    }
    return output;
  }

  async function predecode() {
    const output = await decodeRange(0, frames.length - 1);
    for (let index = 0; index < output.length; index++) {
      images.set(index, await createImageBitmap(output[index]));
      output[index].close();
    }
  }

  if (decodeAll) {
    try { await predecode(); }
    catch { decodeAll = false; for (const image of images.values()) image.close(); images.clear(); }
  }

  async function ensure(index) {
    if (images.has(index)) return images.get(index);
    const first = keyframeAtOrBefore(frames, index);
    const output = await decodeRange(first, index);
    // Keep only the requested frame; close the rest.
    let wanted = null;
    for (let offset = 0; offset < output.length; offset++) {
      if (first + offset === index) wanted = await createImageBitmap(output[offset]);
      output[offset].close();
    }
    if (!wanted) throw new Error('画面帧无法呈现。');
    images.set(index, wanted);
    if (!decodeAll) {
      // Bound the cache for long clips.
      if (images.size > 64) {
        const oldest = images.keys().next().value;
        if (oldest !== index) { images.get(oldest).close(); images.delete(oldest); }
      }
    }
    return wanted;
  }

  const frameFor = (time) => frameAt(frames, Math.max(0, Math.min(parsed.duration - 1e-9, time)))
    || frames[frames.length - 1];

  /** Resolve `time` to the frame containing it and its presentation start. */
  function resolve(time) {
    const frame = frameFor(time);
    return { frame, start: frame.start, end: frame.end };
  }

  /** Decode and return the image for the frame containing `time`. */
  async function imageAt(time) {
    const frame = frameFor(time);
    return { frame, image: await ensure(frame.index) };
  }

  function draw(ctx, frame) {
    const image = images.get(frame.index);
    if (!image) return false;
    ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height);
    return true;
  }

  function isDecoded(index) { return images.has(index); }

  function close() {
    for (const image of images.values()) image.close();
    images.clear();
  }

  return { parsed, frames, resolve, imageAt, draw, frameFor, isDecoded, close };
}
