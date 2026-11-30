// Two-clapper calibration between the silent picture and the host recording.
//
// Each pair of marks (first clap, last clap) gives an affine map:
//
//   picture = offset + ratio * host
//
// `offset` is where host time zero falls on the picture clock, and `ratio`
// is the whole-reel rate difference (picture seconds per host second). Both
// claps must be marked on the picture and on the host sound.

const MIN_SEPARATION = 0.5;
const MAX_RATE_ERROR = 0.1;

export function calibrationFromValues(pictureFirst, pictureLast, hostFirst, hostLast) {
  const values = [pictureFirst, pictureLast, hostFirst, hostLast];
  if (!values.every(Number.isFinite)) throw new Error('两对拍板标记都需要有效的秒数。');
  if (!(pictureLast > pictureFirst) || !(hostLast > hostFirst)) {
    throw new Error('拍板标记需要按首、尾顺序排列。');
  }
  if (pictureLast - pictureFirst < MIN_SEPARATION || hostLast - hostFirst < MIN_SEPARATION) {
    throw new Error('首尾两次拍板至少相隔 0.5 秒。');
  }
  const ratio = (pictureLast - pictureFirst) / (hostLast - hostFirst);
  if (!Number.isFinite(ratio) || ratio <= 0 || Math.abs(ratio - 1) > MAX_RATE_ERROR) {
    throw new Error('两对拍板推导的速率差过大，请检查标记。');
  }
  const offset = pictureFirst - ratio * hostFirst;
  return {
    offset,
    ratio,
    rateError: ratio - 1,
    ratePpm: (ratio - 1) * 1e6,
    // Host clock value of picture zero: negative when the picture starts first.
    hostAtPictureZero: (0 - offset) / ratio,
    pictureAtHostZero: offset,
    marks: { picture: [pictureFirst, pictureLast], host: [hostFirst, hostLast] },
  };
}

export function calibrationFromPairs({ picture, host }) {
  return calibrationFromValues(picture[0], picture[1], host[0], host[1]);
}

export function calibrationSummary(calibration) {
  return {
    offset: calibration.offset,
    offsetMs: calibration.offset * 1000,
    ratio: calibration.ratio,
    ratePpm: calibration.ratePpm,
    hostAtPictureZero: calibration.hostAtPictureZero,
    pictureAtHostZero: calibration.pictureAtHostZero,
  };
}
