export function waveform(samples,columns,frames=samples.length) {
  return Array.from({length:columns},(_,index)=>{
    const start=Math.floor(index*frames/columns), end=Math.min(samples.length,Math.max(start+1,Math.floor((index+1)*frames/columns)));
    let low=0,high=0;
    for(let at=start;at<end;at++) { low=Math.min(low,samples[at]); high=Math.max(high,samples[at]); }
    return [low,high];
  });
}

