export function coveredRange(aligned) {
  const covered=aligned?.covered;
  if(covered && covered.first>=0 && covered.last>=covered.first) return { first:covered.first,last:covered.last };
  return { first:0,last:Math.max(0,(aligned?.samples.length??1)-1) };
}
export function recordingState(aligned,frame) {
  const { first,last }=coveredRange(aligned);
  return frame>=first && frame<=last ? 'recorded' : 'missing';
}
