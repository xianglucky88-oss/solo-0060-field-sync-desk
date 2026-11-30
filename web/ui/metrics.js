export function showMetrics(target,result,extra={}) {
  const readout=result ? [
    ['起点偏移',`${(result.clock.offset*1000).toFixed(2)} ms`],
    ['漂移',`${(result.clock.drift*1e6).toFixed(0)} ppm`],
    ['锚点系数',result.anchors.map(anchor=>anchor.score.toFixed(3)).join(' / ')],
    ['本次测量读取',`${(result.reads/2**20).toFixed(2)} MiB`],
  ] : [];
  const rows=[...readout,...Object.entries(extra)];
  target.replaceChildren(...rows.flatMap(([label,value])=>{
    const dt=document.createElement('dt'), dd=document.createElement('dd'); dt.textContent=label; dd.textContent=value; return [dt,dd];
  }));
}
