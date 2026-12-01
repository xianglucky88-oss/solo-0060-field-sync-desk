export function drawLane(ctx,points,y,color,label,amplitude=65) {
  const width=ctx.canvas.width;
  ctx.strokeStyle='#384857'; ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(width,y); ctx.stroke();
  ctx.strokeStyle=color; ctx.beginPath();
  for(const [index,[low,high]] of points.entries()) { ctx.moveTo(index+.5,y+low*amplitude); ctx.lineTo(index+.5,y+high*amplitude); }
  ctx.stroke(); ctx.fillStyle=color; ctx.font='15px system-ui'; ctx.fillText(label,14,y-amplitude/2-7);
}
