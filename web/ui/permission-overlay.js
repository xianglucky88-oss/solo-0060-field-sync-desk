// 在主机泳道画出许可区间、备机泳道画出禁发段（秒区间）。
export function drawPermissionBands(ctx,{ permits=[],bans=[] },seconds) {
  const width=ctx.canvas.width;
  const band=([start,end],y,color)=>{
    ctx.fillStyle=color;
    ctx.fillRect(start/seconds*width,y-40,(end-start)/seconds*width,80);
  };
  for(const interval of permits) band(interval,80,'rgba(121,223,194,.13)');
  for(const interval of bans) band(interval,183,'rgba(224,122,95,.25)');
}
