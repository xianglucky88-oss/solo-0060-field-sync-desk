export function drawLane(ctx,points,y,color,label) {
  const width=ctx.canvas.width;
  ctx.strokeStyle='#384857'; ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(width,y); ctx.stroke();
  ctx.strokeStyle=color; ctx.beginPath();
  for(const [index,[low,high]] of points.entries()) { ctx.moveTo(index+.5,y+low*65); ctx.lineTo(index+.5,y+high*65); }
  ctx.stroke(); ctx.fillStyle=color; ctx.font='15px system-ui'; ctx.fillText(label,14,y-31);
}
