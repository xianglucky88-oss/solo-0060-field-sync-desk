export function showMetrics(target,result) {
  const metrics=result ? [['起点偏移',`${(result.clock.offset*1000).toFixed(3)} ms`],['漂移',`${(result.clock.drift*1e6).toFixed(0)} ppm`],
    ['锚点系数',result.anchors.map(anchor=>anchor.score.toFixed(3)).join(' / ')],
    ['交付采样率',`${result.aligned.rate} Hz · ${result.aligned.samples.length} 帧`],
    ['静音补齐',`${(result.aligned.padded/result.aligned.rate*1000).toFixed(1)} ms`]] : [];
  target.replaceChildren(...metrics.flatMap(([label,value])=>{
    const dt=document.createElement('dt'), dd=document.createElement('dd'); dt.textContent=label; dd.textContent=value; return [dt,dd];
  }));
}
