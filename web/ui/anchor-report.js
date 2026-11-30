const STATUS_TEXT = {
  supporting: '支持结论',
  ambiguous: '存在歧义',
  unmatched: '无可靠匹配',
};

// 逐锚点列出状态与候选峰，让操作员看清哪些点支持结论、哪些仍有歧义或掉声。
export function showAnchorReport(target, anchors) {
  target.replaceChildren();
  for (const [index, anchor] of anchors.entries()) {
    const item = document.createElement('li');
    item.className = `anchor-status ${anchor.status}`;
    const head = document.createElement('span');
    head.className = 'anchor-head';
    head.textContent = `锚点 ${index + 1} · ${anchor.time.toFixed(2)}s · ${STATUS_TEXT[anchor.status] ?? ''}`;
    item.appendChild(head);
    if (anchor.candidates.length) {
      const detail = document.createElement('span');
      detail.className = 'anchor-detail';
      detail.textContent = anchor.candidates
        .map(candidate => `时延 ${(candidate.delay * 1000).toFixed(1)}ms / 系数 ${candidate.score.toFixed(3)}`)
        .join('　');
      item.appendChild(detail);
    }
    target.appendChild(item);
  }
}
