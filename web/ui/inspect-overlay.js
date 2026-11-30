export function drawInspection(ctx,{ region,calibration,position,seconds,aligned }) {
  const width=ctx.canvas.width, height=ctx.canvas.height;
  if(!(seconds>0)) return;
  const x=time=>time/seconds*width;
  if(aligned?.covered && aligned.covered.first>=0) {
    const { first,last }=aligned.covered, rate=aligned.rate, top=220, bottom=350;
    ctx.fillStyle='rgba(224,108,117,.16)';
    if(first>0) ctx.fillRect(0,top,x(first/rate),bottom-top);
    if(last<aligned.samples.length-1) ctx.fillRect(x((last+1)/rate),top,width-x((last+1)/rate),bottom-top);
  }
  if(region) {
    ctx.fillStyle='rgba(121,223,194,.07)';
    ctx.fillRect(x(region.start),20,x(region.end)-x(region.start),height-39);
    ctx.strokeStyle='rgba(121,223,194,.55)';
    for(const edge of [region.start,region.end]) { ctx.beginPath(); ctx.moveTo(x(edge),20); ctx.lineTo(x(edge),height-19); ctx.stroke(); }
  }
  if(calibration) {
    ctx.fillStyle='rgba(232,194,106,.18)';
    ctx.fillRect(x(calibration.start),20,x(calibration.end)-x(calibration.start),height-39);
  }
  if(position!=null && position>=0 && position<=seconds) {
    ctx.strokeStyle='#f2f5f7';
    ctx.beginPath(); ctx.moveTo(x(position)+.5,20); ctx.lineTo(x(position)+.5,height-19); ctx.stroke();
  }
}
