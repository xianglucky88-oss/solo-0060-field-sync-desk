export function averageBlocks(samples,stride) {
  return Float32Array.from({length:Math.floor(samples.length/stride)},(_,index)=>{
    let total=0;
    for(let offset=0;offset<stride;offset++) total+=samples[index*stride+offset];
    return total/stride;
  });
}
