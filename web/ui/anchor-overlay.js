export function drawAnchors(ctx,times,seconds) {
  for(const [index,time] of times.entries()) {
    if(!(time>=0 && time<=seconds)) continue;
    const x=time*ctx.canvas.width/seconds;
    ctx.fillStyle='#e8c26a'; ctx.fillRect(x,20,1,ctx.canvas.height-39);
    ctx.fillText(`${index+1} · ${time.toFixed(2)}s`,Math.min(x+5,ctx.canvas.width-95),17);
  }
}
