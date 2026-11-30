function row(label, value) {
  const dt = document.createElement('dt');
  const dd = document.createElement('dd');
  dt.textContent = label;
  dd.textContent = value;
  return [dt, dd];
}

export function showMetrics(target, verdict) {
  if (!verdict || verdict.status !== 'decided' || !verdict.clock) {
    target.replaceChildren();
    return;
  }
  const { clock, aligned, anchors } = verdict;
  const supported = anchors.filter(anchor => anchor.status === 'supporting').length;
  const maxResidual = clock.residuals.reduce((top, item) => Math.max(top, item.residualMs), 0);
  const metrics = [
    ['结论', `确定（${supported} 处锚点支持）`],
    ['起点偏移', `${(clock.offset * 1000).toFixed(2)} ms`],
    ['漂移', `${(clock.drift * 1e6).toFixed(0)} ppm`],
    ['最大锚点残差', `${maxResidual.toFixed(3)} ms`],
    ['静音补齐', `${(aligned.padded / aligned.rate * 1000).toFixed(1)} ms`],
  ];
  target.replaceChildren(...metrics.flatMap(([label, value]) => row(label, value)));
}
