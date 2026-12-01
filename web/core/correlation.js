export function correlation(reference,recording,a,b,count) {
  let x=0,y=0,xx=0,yy=0,xy=0;
  for(let index=0;index<count;index++) {
    const left=reference[a+index], right=recording[b+index];
    x+=left; y+=right; xx+=left*left; yy+=right*right; xy+=left*right;
  }
  const denominator=Math.sqrt(Math.max(0,xx-x*x/count)*Math.max(0,yy-y*y/count));
  return denominator>1e-10 ? (xy-x*y/count)/denominator : NaN;
}
