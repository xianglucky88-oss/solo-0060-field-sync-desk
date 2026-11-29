export function transient(time,center,frequency) {
  const t=time-center;
  if(Math.abs(t)>.18) return 0;
  const envelope=Math.exp(-Math.abs(t)*22);
  return envelope*(Math.sin(2*Math.PI*(frequency*t+790*t*t))*.63+Math.sin(2*Math.PI*(frequency*1.51*t+163*t*t))*.30);
}
