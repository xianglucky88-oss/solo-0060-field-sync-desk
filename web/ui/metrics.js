// Renders whichever metric shape it receives: a manual analysis result (clock and
// anchors), a delivered take (length and padding), or a session preview combining
// the two. Missing values are simply omitted.
export function showMetrics(target,result) {
  if(!result) { target.replaceChildren(); return; }
  const clock=result.clock ?? null;
  const aligned=result.aligned ?? result;
  const rows=[];
  if(clock) {
    rows.push(['起点偏移',`${(clock.offset*1000).toFixed(2)} ms`]);
    rows.push(['漂移',`${(clock.drift*1e6).toFixed(0)} ppm`]);
  }
  if(result.anchors) rows.push(['锚点系数',result.anchors.map(anchor=>anchor.score.toFixed(3)).join(' / ')]);
  if(Number.isFinite(aligned?.padded) && Number.isFinite(aligned?.rate)) rows.push(['静音补齐',`${(aligned.padded/aligned.rate*1000).toFixed(1)} ms`]);
  else if(Number.isFinite(aligned?.samples?.length) && Number.isFinite(aligned?.rate)) rows.push(['等长',`${(aligned.samples.length/aligned.rate).toFixed(2)} s`]);
  target.replaceChildren(...rows.flatMap(([label,value])=>{
    const dt=document.createElement('dt'), dd=document.createElement('dd'); dt.textContent=label; dd.textContent=value; return [dt,dd];
  }));
}
