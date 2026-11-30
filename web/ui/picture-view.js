// Draws the picture frame for the current time and handles pointer scrubbing.
//
// The canvas never runs on its own timer: the review controller says which
// frame is current and this module renders exactly that frame. A sequence
// number guards against an older, slower decode overwriting a newer frame.

export function createPictureView(canvas, picture, { onScrub, onDrop } = {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let sequence = 0;
  let dragging = false;

  function clear() {
    ctx.fillStyle = '#0b1117';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  async function show(frame) {
    const ticket = ++sequence;
    const { image } = await picture.imageAt(frame.start);
    if (ticket !== sequence) return false;
    if (image) ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    else {
      ctx.fillStyle = '#1a232d';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    return true;
  }

  function timeFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    return ratio * picture.parsed.duration;
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!onScrub) return;
    dragging = true;
    canvas.setPointerCapture(event.pointerId);
    onScrub(timeFromEvent(event));
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging || !onScrub) return;
    onScrub(timeFromEvent(event));
  });
  const finish = (event) => {
    if (!dragging) return;
    dragging = false;
    try { canvas.releasePointerCapture(event.pointerId); } catch { /* already released */ }
    if (onDrop) onDrop(timeFromEvent(event));
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);

  clear();
  return { show, clear };
}
