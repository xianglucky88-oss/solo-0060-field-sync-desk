// result 为完整测量结果；headEvidence 是已确认但可能尚未完成全流程的片头匹配。
export function showMetrics(target,result,headEvidence) {
  const metrics=[];
  if(headEvidence) {
    metrics.push(['片头锚点系数',headEvidence.anchor.score.toFixed(3)],
      ['片头匹配延迟',`${(headEvidence.anchor.delay*1000).toFixed(2)} ms`]);
  }
  if(result) {
    metrics.push(['起点偏移',`${(result.clock.offset*1000).toFixed(2)} ms`],
      ['漂移',`${(result.clock.drift*1e6).toFixed(0)} ppm`],
      ['锚点系数',result.anchors.map(anchor=>anchor.score.toFixed(3)).join(' / ')],
      ['静音补齐',`${(result.aligned.padded/result.aligned.rate*1000).toFixed(1)} ms`]);
  }
  target.replaceChildren(...metrics.flatMap(([label,value])=>{
    const dt=document.createElement('dt'), dd=document.createElement('dd');
    dt.textContent=label; dd.textContent=value; return [dt,dd];
  }));
}
