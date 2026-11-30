const STATUS_COLOR = {
  supporting: '#79dfc2',
  ambiguous: '#e8c26a',
  unmatched: '#e07a6a',
};
const STATUS_LABEL = {
  supporting: '支持',
  ambiguous: '歧义',
  unmatched: '无匹配',
};

export function drawAnchors(ctx, anchors, seconds) {
  ctx.font = '13px system-ui';
  anchors.forEach((anchor, index) => {
    const time = anchor.time;
    if (!(time >= 0 && time <= seconds)) return;
    const x = time * ctx.canvas.width / seconds;
    const color = STATUS_COLOR[anchor.status] ?? '#e8c26a';
    ctx.fillStyle = color;
    ctx.fillRect(x, 20, 1, ctx.canvas.height - 39);
    const label = `${index + 1} · ${time.toFixed(2)}s · ${STATUS_LABEL[anchor.status] ?? ''}`;
    ctx.fillText(label, Math.min(x + 5, ctx.canvas.width - 130), 17);
  });
}
