export function inspectInput(canvas,{ seconds,target,onMark,onSeek }) {
  let pointer=null, startX=0, startTime=0, dragged=false;
  const timeAt=event=>{
    const rect=canvas.getBoundingClientRect();
    const ratio=rect.width>0 ? (event.clientX-rect.left)/rect.width : 0;
    return Math.min(seconds(),Math.max(0,ratio*seconds()));
  };
  canvas.addEventListener('pointerdown',event=>{
    if(event.button!==0 || pointer!==null) return;
    pointer=event.pointerId; startX=event.clientX; startTime=timeAt(event); dragged=false;
    canvas.setPointerCapture(pointer);
  });
  canvas.addEventListener('pointermove',event=>{
    if(event.pointerId!==pointer) return;
    if(!dragged && Math.abs(event.clientX-startX)>4) dragged=true;
    if(dragged) {
      const now=timeAt(event);
      onMark(Math.min(startTime,now),Math.max(startTime,now),target(),false);
    }
  });
  canvas.addEventListener('pointerup',event=>{
    if(event.pointerId!==pointer) return;
    const now=timeAt(event);
    if(dragged && now!==startTime) onMark(Math.min(startTime,now),Math.max(startTime,now),target(),true);
    else if(!dragged) onSeek(now);
    pointer=null;
  });
  canvas.addEventListener('pointercancel',()=>{ pointer=null; });
}
