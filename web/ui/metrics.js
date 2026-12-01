export function showMetrics(target,result) {
  const metrics=result ? [['起点偏移',`${(result.clock.offset*1000).toFixed(2)} ms`],['漂移',`${(result.clock.drift*1e6).toFixed(0)} ppm`],
    ['锚点系数',result.anchors.map(anchor=>Math.abs(anchor.score).toFixed(3)).join(' / ')],
    ['锚点声道',result.anchors.map(anchor=>anchor.channel===0?'左':'右').join(' / ')],
    ['锚点极性',result.anchors.map(anchor=>anchor.polarity<0?'反相':'同相').join(' / ')],
    ['导出声道数',`${result.aligned.channels.length} 声道`],
    ['静音补齐',`${(result.aligned.padded/result.aligned.rate*1000).toFixed(1)} ms`]] : [];
  target.replaceChildren(...metrics.flatMap(([label,value])=>{
    const dt=document.createElement('dt'), dd=document.createElement('dd'); dt.textContent=label; dd.textContent=value; return [dt,dd];
  }));
}
