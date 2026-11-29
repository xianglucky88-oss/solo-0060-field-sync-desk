export function readTag(view,start) {
  return String.fromCharCode(...Array.from({length:4},(_,index)=>view.getUint8(start+index)));
}
export function writeTag(view,start,tag) {
  for(let index=0;index<4;index++) view.setUint8(start+index,tag.charCodeAt(index));
}
